import { Router } from 'express';
import { z } from 'zod';
import { type Actor } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const corrections=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
corrections.get('/',async(_req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows}=await pool.query(`SELECT c.*,a.employee_id,e.name,e.manager_id
    FROM attendance_corrections c JOIN attendance a ON a.id=c.attendance_id JOIN employees e ON e.id=a.employee_id
    WHERE $1 IN ('hr','admin') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2) ORDER BY c.id DESC LIMIT 100`,
  [actor.role,actor.employee_id]);
  res.json({data:rows});
});
corrections.post('/',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({attendanceId:id,clockIn:z.iso.datetime({offset:true}),clockOut:z.iso.datetime({offset:true}),
    reason:z.string().trim().min(2).max(400)}).strict().parse(req.body);
  if(Date.parse(p.clockOut)<Date.parse(p.clockIn)||Date.parse(p.clockOut)>Date.now())
    throw new HttpError(422,'Correction times must be ordered and in the past');
  const row=await transaction(async client=>{
    const {rows:[item]}=await client.query(`INSERT INTO attendance_corrections(attendance_id,requested_in,requested_out,reason)
      SELECT id,$3,$4,$5 FROM attendance WHERE id=$1 AND employee_id=$2 RETURNING id,state`,
    [p.attendanceId,actor.employee_id,p.clockIn,p.clockOut,p.reason]);
    if(!item)throw new HttpError(404,'Attendance record unavailable');
    await audit(res.locals.requestId,actor.id,'attendance_correction_requested','attendance_correction',item.id,client);
    return item;
  });
  res.status(201).json({data:row});
});
corrections.post('/:id/decision',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const key=id.parse(req.params.id);
  const {decision}=z.object({decision:z.enum(['approved','rejected'])}).strict().parse(req.body);
  await transaction(async client=>{
    const {rows:[row]}=await client.query(`SELECT c.*,e.id AS employee_id,e.manager_id
      FROM attendance_corrections c JOIN attendance a ON a.id=c.attendance_id JOIN employees e ON e.id=a.employee_id
      WHERE c.id=$1 FOR UPDATE OF c,a`,[key]);
    if(!row)throw new HttpError(404,'Attendance correction unavailable');
    if(actor.employee_id===row.employee_id||!(['hr','admin'].includes(actor.role)||
      actor.role==='manager'&&actor.employee_id===row.manager_id))throw new HttpError(403,'Access denied');
    if(row.state!=='pending')throw new HttpError(409,'Correction is already closed');
    if(decision==='approved')await client.query('UPDATE attendance SET clock_in=$2,clock_out=$3 WHERE id=$1',
      [row.attendance_id,row.requested_in,row.requested_out]);
    await client.query('UPDATE attendance_corrections SET state=$2 WHERE id=$1',[key,decision]);
    await audit(res.locals.requestId,actor.id,`attendance_correction_${decision}`,'attendance_correction',key,client);
  });
  res.json({data:{id:key,state:decision}});
});

