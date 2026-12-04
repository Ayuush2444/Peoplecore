import { Router } from 'express';
import { z } from 'zod';
import { allow, type Actor } from './auth.js';
import { pool, transaction } from './db.js';
import { audit, HttpError } from './http.js';

export const workforce = Router();
const id = z.coerce.number().int().min(1).max(2147483647);
const day = z.iso.date();
const scope = "($1 IN ('hr','admin') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2))";

workforce.get('/leave/options', async (_req, res) => {
  const actor: Actor = res.locals.actor;
  const { rows } = await pool.query(`SELECT t.id,t.name,t.paid,b.year,b.remaining
    FROM leave_types t LEFT JOIN leave_balances b ON b.type_id=t.id AND b.employee_id=$1
    AND b.year IN (extract(year FROM current_date),extract(year FROM current_date)+1)
    ORDER BY t.id,b.year`, [actor.employee_id]);
  res.json({ data: rows });
});

workforce.get('/leave', async (_req, res) => {
  const actor: Actor = res.locals.actor;
  const { rows } = await pool.query(`SELECT l.id,l.employee_id,e.name,t.name AS type,l.start_day::text,
    l.end_day::text,l.days,l.state,e.manager_id
    FROM leave_requests l JOIN employees e ON e.id=l.employee_id JOIN leave_types t ON t.id=l.type_id
    WHERE ${scope} ORDER BY l.id DESC LIMIT 100`, [actor.role, actor.employee_id]);
  res.json({ data: rows });
});

workforce.post('/leave', async (req, res) => {
  const actor: Actor = res.locals.actor;
  const input = z.object({ typeId: id, start: day, end: day, reason: z.string().trim().min(2).max(400) })
    .strict().refine((v) => v.start <= v.end && v.start.slice(0,4) === v.end.slice(0,4),
      'Dates must be ordered and within the same calendar year').parse(req.body);
  const item = await transaction(async (client) => {
    const { rows: [data] } = await client.query(`SELECT e.manager_id,e.status,t.paid,
      (SELECT count(*)::int FROM generate_series($2::date,$3::date,interval '1 day') AS d(day)
       WHERE extract(isodow FROM d.day)<6 AND NOT EXISTS (SELECT FROM holidays h WHERE h.day=d.day::date)) AS days
      FROM employees e CROSS JOIN leave_types t WHERE e.id=$1 AND t.id=$4 FOR UPDATE OF e`,
    [actor.employee_id, input.start, input.end, input.typeId]);
    if (!data || data.status !== 'active' || !data.days) throw new HttpError(422, 'Leave requires an active employee, leave type and working days');
    const { rows: [row] } = await client.query(`INSERT INTO leave_requests
      (employee_id,type_id,start_day,end_day,days,reason,state) VALUES ($1,$2,$3,$4,$5,$6,$7)
      RETURNING id,state,days`, [actor.employee_id,input.typeId,input.start,input.end,data.days,input.reason,
      data.manager_id ? 'manager_pending' : 'hr_pending']);
    await audit(res.locals.requestId, actor.id, 'leave_requested', 'leave', row.id, client);
    return row;
  });
  res.status(201).json({ data: item });
});

workforce.post('/leave/:id/decision', async (req, res) => {
  const actor: Actor = res.locals.actor;
  const request = id.parse(req.params.id);
  const { decision } = z.object({ decision: z.enum(['approve','reject','cancel']) }).strict().parse(req.body);
  const result = await transaction(async (client) => {
    const { rows: [row] } = await client.query(`SELECT l.*,extract(year FROM l.start_day)::int AS year,
      e.manager_id,t.paid FROM leave_requests l JOIN employees e ON e.id=l.employee_id
      JOIN leave_types t ON t.id=l.type_id WHERE l.id=$1 FOR UPDATE OF l`, [request]);
    if (!row) throw new HttpError(404,'Leave request unavailable');
    const owner = actor.employee_id === row.employee_id;
    const manager = actor.role === 'manager' && actor.employee_id === row.manager_id;
    const hr = actor.role === 'hr' || actor.role === 'admin';
    if (decision === 'cancel' ? !owner : owner || (!manager && !hr)) throw new HttpError(403,'Access denied');
    const pending = ['manager_pending','hr_pending'].includes(row.state);
    let state: string;
    if (decision === 'cancel') {
      if (!pending && row.state !== 'approved') throw new HttpError(409,'Leave is already closed');
      state = 'cancelled';
    } else {
      if (!(manager && row.state === 'manager_pending') && !(hr && row.state === 'hr_pending'))
        throw new HttpError(409,'This approval stage is unavailable');
      state = decision === 'reject' ? 'rejected' : row.state === 'manager_pending' ? 'hr_pending' : 'approved';
    }
    if (row.paid && (state === 'approved' || (state === 'cancelled' && row.state === 'approved'))) {
      const delta = state === 'approved' ? -row.days : row.days;
      const balance = await client.query(`UPDATE leave_balances SET remaining=remaining+$4
        WHERE employee_id=$1 AND type_id=$2 AND year=$3 AND remaining+$4>=0`,
      [row.employee_id,row.type_id,row.year,delta]);
      if (!balance.rowCount) throw new HttpError(409,'Insufficient leave balance');
    }
    await client.query('UPDATE leave_requests SET state=$2 WHERE id=$1',[row.id,state]);
    await audit(res.locals.requestId,actor.id,`leave_${state}`,'leave',row.id,client);
    return { id: row.id, state };
  });
  res.json({ data: result });
});

workforce.get('/shifts', async (_req,res) => {
  const { rows } = await pool.query('SELECT * FROM shifts ORDER BY name');
  res.json({ data: rows });
});

workforce.post('/shifts', allow('hr','admin'), async (req,res) => {
  const p = z.object({ name:z.string().trim().min(2).max(60), timezone:z.string().max(70),
    begins:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    ends:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).strict().parse(req.body);
  const zone = await pool.query('SELECT 1 FROM pg_timezone_names WHERE name=$1',[p.timezone]);
  if (!zone.rowCount || p.begins === p.ends) throw new HttpError(422,'Invalid shift hours or time zone');
  const actor: Actor = res.locals.actor;
  const row = await transaction(async (client) => {
    const { rows: [shift] } = await client.query(`INSERT INTO shifts(name,timezone,begins,ends)
      VALUES ($1,$2,$3,$4) RETURNING *`, [p.name,p.timezone,p.begins,p.ends]);
    await audit(res.locals.requestId,actor.id,'shift_created','shift',shift.id,client);
    return shift;
  });
  res.status(201).json({ data: row });
});

workforce.get('/shift-assignments', async (req,res) => {
  const actor: Actor = res.locals.actor;
  const range=z.object({start:day.optional(),end:day.optional()}).strict()
    .refine(q=>!q.start||!q.end||q.start<=q.end,'Date range must be ordered').parse(req.query);
  const { rows } = await pool.query(`SELECT a.id,e.name,s.name AS shift,a.work_day::text,a.starts_at,a.ends_at
    FROM shift_assignments a JOIN employees e ON e.id=a.employee_id JOIN shifts s ON s.id=a.shift_id
    WHERE ${scope} AND ($3::date IS NULL OR a.work_day >= $3) AND ($4::date IS NULL OR a.work_day <= $4)
    ORDER BY a.starts_at DESC LIMIT 100`, [actor.role,actor.employee_id,range.start??null,range.end??null]);
  res.json({ data: rows });
});

workforce.post('/shift-assignments', allow('hr','admin'), async (req,res) => {
  const p = z.object({ employeeId:id,shiftId:id,date:day }).strict().parse(req.body);
  const actor: Actor = res.locals.actor;
  const row = await transaction(async (client) => {
    await client.query('SELECT id FROM employees WHERE id=$1 FOR UPDATE',[p.employeeId]);
    const { rows: [assignment] } = await client.query(`INSERT INTO shift_assignments
      (employee_id,shift_id,work_day,starts_at,ends_at)
      SELECT e.id,s.id,$3::date,($3::date+s.begins) AT TIME ZONE s.timezone,
        (($3::date+CASE WHEN s.ends<s.begins THEN 1 ELSE 0 END)+s.ends) AT TIME ZONE s.timezone
      FROM shifts s CROSS JOIN employees e WHERE s.id=$2 AND e.id=$1 AND e.status='active'
      RETURNING *`,[p.employeeId,p.shiftId,p.date]);
    if (!assignment) throw new HttpError(404,'Shift or active employee unavailable');
    await audit(res.locals.requestId,actor.id,'shift_assigned','shift_assignment',assignment.id,client);
    return assignment;
  });
  res.status(201).json({ data: row });
});

workforce.get('/attendance', async (_req,res) => {
  const actor: Actor = res.locals.actor;
  const { rows } = await pool.query(`SELECT a.id,e.name,a.employee_id,a.clock_in,a.clock_out,
      CASE WHEN s.id IS NOT NULL THEN greatest(0,floor(extract(epoch FROM a.clock_in-s.starts_at)/60)) END AS late_minutes,
      CASE WHEN a.clock_out IS NOT NULL AND s.id IS NOT NULL THEN greatest(0,floor(extract(epoch FROM s.ends_at-a.clock_out)/60)) END AS early_minutes,
      CASE WHEN a.clock_out IS NOT NULL AND s.id IS NOT NULL THEN greatest(0,floor(extract(epoch FROM a.clock_out-greatest(a.clock_in,s.ends_at))/60)) END AS overtime_minutes
    FROM attendance a JOIN employees e ON e.id=a.employee_id LEFT JOIN shift_assignments s ON s.id=a.assignment_id
    WHERE ${scope} ORDER BY a.clock_in DESC LIMIT 100`,[actor.role,actor.employee_id]);
  res.json({ data: rows });
});

workforce.post('/attendance/:action', async (req,res) => {
  const actor: Actor = res.locals.actor;
  const action = z.enum(['clock-in','clock-out']).parse(req.params.action);
  const row = await transaction(async (client) => {
    const { rows: [employee] } = await client.query('SELECT status FROM employees WHERE id=$1 FOR UPDATE',[actor.employee_id]);
    if (employee.status !== 'active') throw new HttpError(409,'Attendance requires an active employee');
    const result = action === 'clock-in' ? await client.query(`INSERT INTO attendance(employee_id,assignment_id)
      SELECT $1,(SELECT id FROM shift_assignments WHERE employee_id=$1 AND now()>=starts_at-interval '1 hour'
        AND now()<ends_at ORDER BY starts_at DESC LIMIT 1) RETURNING id,clock_in,clock_out`,[actor.employee_id])
      : await client.query(`UPDATE attendance SET clock_out=now() WHERE employee_id=$1 AND clock_out IS NULL
        RETURNING id,clock_in,clock_out`,[actor.employee_id]);
    const record = result.rows[0];
    if (!record) throw new HttpError(409,'No open attendance record');
    await audit(res.locals.requestId,actor.id,action,'attendance',record.id,client);
    return record;
  });
  res.status(action === 'clock-in' ? 201 : 200).json({ data: row });
});

