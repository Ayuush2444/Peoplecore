import { Router } from 'express';
import { z } from 'zod';
import { allow,type Actor } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const scheduling=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
const scope="($1 IN ('hr','admin') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2))";

scheduling.get('/history',async(_req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows}=await pool.query(`SELECT h.id,s.work_day::text,e.name,
    a.name AS old_shift,b.name AS new_shift,h.old_start,h.old_end,h.new_start,h.new_end,h.changed_at
    FROM shift_assignment_history h JOIN shift_assignments s ON s.id=h.assignment_id
    JOIN employees e ON e.id=s.employee_id JOIN shifts a ON a.id=h.old_shift_id JOIN shifts b ON b.id=h.new_shift_id
    WHERE ${scope} ORDER BY h.id DESC LIMIT 100`,[actor.role,actor.employee_id]);
  res.json({data:rows});
});

scheduling.post('/:id/change',allow('hr','admin'),async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const assignmentId=id.parse(req.params.id);
  const {shiftId}=z.object({shiftId:id}).strict().parse(req.body);
  const assignment=await transaction(async client=>{
    const {rows:[current]}=await client.query(`SELECT s.employee_id FROM shift_assignments s JOIN employees e ON e.id=s.employee_id
      WHERE s.id=$1 FOR UPDATE OF e`,[assignmentId]);
    if(!current)throw new HttpError(404,'Assignment unavailable');
    const {rows:[prior]}=await client.query(`SELECT id,shift_id,starts_at,ends_at,starts_at>now() AS future
      FROM shift_assignments WHERE id=$1 FOR UPDATE`,[assignmentId]);
    if(!prior.future)throw new HttpError(409,'A shift change must be scheduled before the existing shift starts');
    if(prior.shift_id===shiftId)throw new HttpError(409,'Employee already has this shift');
    const {rows:[updated]}=await client.query(`UPDATE shift_assignments a SET shift_id=s.id,
      starts_at=(a.work_day+s.begins) AT TIME ZONE s.timezone,
      ends_at=((a.work_day+CASE WHEN s.ends<s.begins THEN 1 ELSE 0 END)+s.ends) AT TIME ZONE s.timezone
      FROM shifts s WHERE a.id=$1 AND s.id=$2 AND (a.work_day+s.begins) AT TIME ZONE s.timezone>now()
      AND NOT EXISTS (SELECT FROM attendance p WHERE p.assignment_id=a.id)
      RETURNING a.id,a.shift_id,a.starts_at,a.ends_at`,[assignmentId,shiftId]);
    if(!updated)throw new HttpError(409,'Replacement must be a future shift without existing attendance');
    await client.query(`INSERT INTO shift_assignment_history
      (assignment_id,old_shift_id,new_shift_id,old_start,old_end,new_start,new_end)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[assignmentId,prior.shift_id,updated.shift_id,
      prior.starts_at,prior.ends_at,updated.starts_at,updated.ends_at]);
    await audit(res.locals.requestId,actor.id,'shift_changed','shift_assignment',assignmentId,client);
    return updated;
  });
  res.json({data:assignment});
});

