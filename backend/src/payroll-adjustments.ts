import { Router } from 'express';
import { z } from 'zod';
import { allow,type Actor } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const adjustments=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
adjustments.use(allow('payroll','admin'));
adjustments.get('/',async(_req,res)=>{
  const {rows}=await pool.query(`SELECT id,original_run_id,employee_id,effective_on::text,kind,amount::text,
    reason,approved_by,applied_run_id FROM payroll_adjustments ORDER BY id DESC LIMIT 100`);
  res.json({data:rows});
});
adjustments.post('/',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({runId:id,employeeId:id,effectiveOn:z.iso.date(),kind:z.enum(['earning','deduction']),
    amount:z.string().regex(/^\d{1,14}(\.\d{1,2})?$/).refine(s=>/[1-9]/.test(s),'Amount must be positive'),
    reason:z.string().trim().min(2).max(400)}).strict().parse(req.body);
  const row=await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(721373)');
    const {rows:[item]}=await client.query(`INSERT INTO payroll_adjustments(original_run_id,employee_id,
      effective_on,kind,amount,reason,entered_by)
      SELECT r.id,p.employee_id,$3,$4,$5,$6,$7 FROM payroll_runs r JOIN payroll_items p ON p.run_id=r.id
      WHERE r.id=$1 AND p.employee_id=$2 AND r.state='executed' AND r.end_day<$3::date
        AND NOT EXISTS(SELECT FROM payroll_runs t WHERE $3::date BETWEEN t.start_day AND t.end_day)
      RETURNING id`,[p.runId,p.employeeId,p.effectiveOn,p.kind,p.amount,p.reason,actor.id]);
    if(!item)throw new HttpError(409,'Correction requires an executed item and an unlocked later period');
    await audit(res.locals.requestId,actor.id,'payroll_correction_entered','payroll_adjustment',item.id,client);
    return item;
  });
  res.status(201).json({data:row});
});
adjustments.post('/:id/approve',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const key=id.parse(req.params.id);
  await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(721373)');
    const result=await client.query(`UPDATE payroll_adjustments a SET approved_by=$2 WHERE a.id=$1 AND
      a.approved_by IS NULL AND a.entered_by<>$2 AND NOT EXISTS(SELECT FROM payroll_runs t
        WHERE a.effective_on BETWEEN t.start_day AND t.end_day)`,[key,actor.id]);
    if(!result.rowCount)throw new HttpError(409,'Approval requires a separate actor and an unlocked later period');
    await audit(res.locals.requestId,actor.id,'payroll_correction_approved','payroll_adjustment',key,client);
  });
  res.status(204).end();
});

