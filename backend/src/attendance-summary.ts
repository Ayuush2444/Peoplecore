import { Router } from 'express';
import { z } from 'zod';
import { type Actor } from './auth.js';
import { pool } from './db.js';
import { HttpError } from './http.js';

export const attendanceSummary=Router();
attendanceSummary.get('/',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const q=z.object({start:z.iso.date(),end:z.iso.date()}).strict().parse(req.query);
  if(q.start>q.end||Date.parse(q.end)-Date.parse(q.start)>31*86400000)
    throw new HttpError(422,'Select a reporting period of 32 days or fewer');
  const {rows}=await pool.query(`SELECT e.id,e.name,
    count(s.id)::int AS scheduled,count(a.id)::int AS attended,
    count(*) FILTER(WHERE a.id IS NULL AND h.day IS NULL)::int AS missing_clock_ins,
    count(*) FILTER(WHERE a.id IS NOT NULL AND a.clock_out IS NULL)::int AS missing_clock_outs,
    count(*) FILTER(WHERE a.clock_in>s.starts_at)::int AS late,
    count(*) FILTER(WHERE h.day IS NOT NULL)::int AS holiday_assignments
    FROM shift_assignments s JOIN employees e ON e.id=s.employee_id
    LEFT JOIN attendance a ON a.assignment_id=s.id LEFT JOIN holidays h ON h.day=s.work_day
    WHERE s.work_day BETWEEN $1::date AND $2::date AND s.ends_at<now()
    AND ($3 IN ('hr','admin') OR e.id=$4 OR ($3='manager' AND e.manager_id=$4))
    GROUP BY e.id ORDER BY e.name,e.id LIMIT 100`,[q.start,q.end,actor.role,actor.employee_id]);
  res.json({data:rows});
});

