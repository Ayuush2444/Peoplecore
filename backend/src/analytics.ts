import { Router } from 'express';
import { z } from 'zod';
import { allow } from './auth.js';
import { transaction } from './db.js';
import { HttpError } from './http.js';

export const analytics=Router();
const service=process.env.ANALYTICS_URL??'http://127.0.0.1:8318';
analytics.get('/workforce',allow('hr','admin'),async(req,res)=>{
  const q=z.object({start:z.iso.date(),end:z.iso.date(),departmentId:z.coerce.number().int().min(1).max(2147483647).optional()})
    .strict().parse(req.query);
  if(q.start>q.end||(Date.parse(q.end)-Date.parse(q.start))/86400000>366||q.start.slice(0,4)!==q.end.slice(0,4))
    throw new HttpError(422,'Choose a date range within a single calendar year');
  const params=[q.start,q.end,q.departmentId??null];
  const facts=await transaction(async client=>{
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows:dept}=await client.query(`SELECT d.name,count(e.id)::int AS employees,
      count(e.id) FILTER(WHERE e.joined_on<=$2::date AND (e.exited_on IS NULL OR e.exited_on>$2::date)
        AND e.status<>'onboarding')::int AS active
      FROM departments d LEFT JOIN employees e ON e.department_id=d.id AND e.joined_on<=$2::date
      WHERE ($3::int IS NULL OR d.id=$3) AND $1::date<=$2::date GROUP BY d.id ORDER BY d.name`,params);
    const {rows:[punches]}=await client.query(`SELECT count(*)::int AS scheduled,
      count(a.id)::int AS attended,count(*) FILTER(WHERE a.id IS NULL)::int AS absent,
      count(*) FILTER(WHERE a.clock_in>s.starts_at)::int AS late,
      coalesce(sum(greatest(0,floor(extract(epoch FROM (a.clock_out-greatest(a.clock_in,s.ends_at)))/60)))
        FILTER(WHERE a.clock_out IS NOT NULL),0)::int AS overtime_minutes
      FROM shift_assignments s JOIN employees e ON e.id=s.employee_id
      LEFT JOIN attendance a ON a.assignment_id=s.id WHERE s.work_day BETWEEN $1::date AND $2::date
      AND s.ends_at<=now() AND ($3::int IS NULL OR e.department_id=$3)`,params);
    const {rows:trends}=await client.query(`SELECT to_char(m,'YYYY-MM') AS month,
      count(e.id) FILTER(WHERE e.joined_on BETWEEN $1::date AND $2::date AND date_trunc('month',e.joined_on)=m)::int AS hires,
      count(e.id) FILTER(WHERE e.exited_on BETWEEN $1::date AND $2::date AND date_trunc('month',e.exited_on)=m)::int AS exits
      FROM generate_series(date_trunc('month',$1::date),date_trunc('month',$2::date),interval '1 month') m
      LEFT JOIN employees e ON ($3::int IS NULL OR e.department_id=$3)
        AND (date_trunc('month',e.joined_on)=m OR date_trunc('month',e.exited_on)=m)
      GROUP BY m ORDER BY m`,params);
    const {rows:[leave]}=await client.query(`SELECT
      (SELECT count(*)::int FROM leave_requests l JOIN employees e ON e.id=l.employee_id
        JOIN leave_types t ON t.id=l.type_id CROSS JOIN LATERAL generate_series(
          greatest(l.start_day,$1::date),least(l.end_day,$2::date),interval '1 day') d(day)
        WHERE l.state='approved' AND t.paid AND ($3::int IS NULL OR e.department_id=$3)
        AND extract(isodow FROM d.day)<6 AND NOT EXISTS(SELECT FROM holidays h WHERE h.day=d.day::date)) AS approved_leave_days,
      (SELECT coalesce(sum(b.remaining),0)::int FROM leave_balances b JOIN employees e ON e.id=b.employee_id
        WHERE b.year=extract(year FROM $2::date) AND ($3::int IS NULL OR e.department_id=$3)) AS leave_remaining`,params);
    return { headcount:dept.reduce((sum,d)=>sum+d.employees,0),active:dept.reduce((sum,d)=>sum+d.active,0),
      departments:Object.fromEntries(dept.map(d=>[d.name,d.active])),...punches,...leave,trends };
  });
  try {
    const report=await fetch(service+'/api/v1/workforce',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(facts),signal:AbortSignal.timeout(4000)});
    if(!report.ok) throw new Error('Analytics calculation failed');
    res.json({data:await report.json()});
  } catch { throw new HttpError(503,'Analytics service unavailable'); }
});

