import { Router } from 'express';
import { z } from 'zod';
import { type Actor } from './auth.js';
import { HttpError, audit } from './http.js';
import { pool, transaction } from './db.js';

export const lifecycle = Router();
const id = z.coerce.number().int().min(1).max(2147483647);
const isHr = (actor: Actor) => ['hr','admin'].includes(actor.role);

lifecycle.get('/', async (_req,res) => {
  const actor: Actor = res.locals.actor;
  const { rows } = await pool.query(`SELECT c.id,c.kind,c.state,c.effective_day::text,e.name,
    e.id AS employee_id,e.manager_id, COALESCE(tasks.items,'[]') AS tasks
    FROM lifecycle_cases c JOIN employees e ON e.id=c.employee_id
    LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',t.id,'label',t.label,
    'completed',t.completed_at IS NOT NULL) ORDER BY t.id) AS items
      FROM lifecycle_tasks t WHERE t.case_id=c.id) tasks ON true
    WHERE $1 OR e.id=$2 OR ($3='manager' AND e.manager_id=$2)
    ORDER BY c.id DESC LIMIT 100`,[isHr(actor),actor.employee_id,actor.role]);
  res.json({ data: rows });
});

lifecycle.post('/', async (req,res) => {
  const actor: Actor = res.locals.actor;
  const p = z.object({ kind:z.enum(['onboarding','offboarding']),employeeId:id.optional(),
    effectiveDay:z.iso.date() }).strict().parse(req.body);
  const employeeId = p.employeeId ?? actor.employee_id;
  if (p.kind === 'onboarding' ? !isHr(actor) : employeeId !== actor.employee_id)
    throw new HttpError(403,'Access denied');
  const result = await transaction(async (client) => {
    const { rows:[employee] } = await client.query(`SELECT status,manager_id,
      joined_on <= $2::date AS valid_date FROM employees WHERE id=$1 FOR UPDATE`,[employeeId,p.effectiveDay]);
    const onboarding = p.kind === 'onboarding';
    if (!employee?.valid_date || employee.status !== (onboarding ? 'onboarding' : 'active'))
      throw new HttpError(409,'Employee status or effective date is incompatible with this request');
    const state = onboarding ? 'checklist' : employee.manager_id ? 'manager_pending' : 'hr_pending';
    const { rows:[record] } = await client.query(`INSERT INTO lifecycle_cases(employee_id,kind,state,effective_day)
      VALUES ($1,$2,$3,$4) RETURNING id,state`,[employeeId,p.kind,state,p.effectiveDay]);
    const tasks = onboarding ? ['Verify joining documents','Confirm equipment handover','Confirm start readiness']
      : ['Verify asset return','Archive exit documents','Prepare final settlement'];
    await client.query('INSERT INTO lifecycle_tasks(case_id,label) SELECT $1,unnest($2::text[])',[record.id,tasks]);
    await audit(res.locals.requestId,actor.id,`${p.kind}_requested`,'lifecycle',record.id,client);
    return record;
  });
  res.status(201).json({ data:result });
});

lifecycle.post('/:id/action', async (req,res) => {
  const actor: Actor = res.locals.actor;
  const caseId = id.parse(req.params.id);
  const p = z.discriminatedUnion('action',[
    z.object({ action:z.literal('advance') }).strict(),
    z.object({ action:z.literal('complete-task'),taskId:id }).strict(),
  ]).parse(req.body);
  const state = await transaction(async (client) => {
    const { rows:[record] } = await client.query(`SELECT c.*,e.manager_id,e.status,
      c.effective_day<=current_date AS effective FROM lifecycle_cases c JOIN employees e ON e.id=c.employee_id
      WHERE c.id=$1 FOR UPDATE OF c,e`,[caseId]);
    if (!record) throw new HttpError(404,'Lifecycle request unavailable');
    const manager = actor.role === 'manager' && actor.employee_id === record.manager_id;
    const allowed = record.state === 'manager_pending' ? manager : isHr(actor);
    if (!allowed || (record.kind === 'offboarding' && actor.employee_id === record.employee_id))
      throw new HttpError(403,'Access denied');
    if (p.action === 'complete-task') {
      if (record.state !== 'checklist') throw new HttpError(409,'Checklist is unavailable');
      const updated = await client.query(`UPDATE lifecycle_tasks SET completed_at=COALESCE(completed_at,now())
        WHERE id=$1 AND case_id=$2`,[p.taskId,caseId]);
      if (!updated.rowCount) throw new HttpError(404,'Checklist task unavailable');
      await audit(res.locals.requestId,actor.id,'lifecycle_task_completed','lifecycle_task',p.taskId,client);
      return record.state as string;
    }
    let next: string;
    switch(record.state) {
      case 'manager_pending': next='hr_pending'; break;
      case 'hr_pending': next='checklist'; break;
      case 'checklist': {
        const { rowCount } = await client.query('SELECT 1 FROM lifecycle_tasks WHERE case_id=$1 AND completed_at IS NULL',[caseId]);
        if (rowCount || !record.effective) throw new HttpError(409,'Checklist and effective date must be satisfied');
        const onboarding = record.kind === 'onboarding';
        const updated = await client.query(`UPDATE employees SET status=$2,exited_on=$3 WHERE id=$1 AND status=$4`,
          [record.employee_id,onboarding?'active':'exited',onboarding?null:record.effective_day,onboarding?'onboarding':'active']);
        if (!updated.rowCount) throw new HttpError(409,'Employee status changed');
        if (!onboarding) await client.query(`UPDATE sessions SET revoked_at=now() WHERE revoked_at IS NULL
          AND account_id IN (SELECT id FROM accounts WHERE employee_id=$1)`,[record.employee_id]);
        next='complete';
        break;
      }
      default: throw new HttpError(409,'Lifecycle case is already closed');
    }
    await client.query('UPDATE lifecycle_cases SET state=$2 WHERE id=$1',[caseId,next]);
    await audit(res.locals.requestId,actor.id,`lifecycle_${next}`,'lifecycle',caseId,client);
    return next;
  });
  res.json({ data:{ id:caseId,state } });
});

