import { Router } from 'express';
import { z } from 'zod';
import { allow } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const integrations=Router();
integrations.get('/outbox',allow('hr','admin'),async(_req,res)=>{
  const {rows}=await pool.query(`SELECT o.id,o.event,o.entity_id,o.created_at,o.processed_at,o.failed_at,o.failure,o.recovery_count,
    coalesce(jsonb_agg(jsonb_build_object('channel',p.channel,'subject',p.subject)) FILTER(WHERE p.channel IS NOT NULL),'[]') AS previews
    FROM integration_outbox o LEFT JOIN integration_previews p ON p.outbox_id=o.id
    GROUP BY o.id ORDER BY o.id DESC LIMIT 100`);
  res.json({data:rows});
});
integrations.post('/outbox/:id/retry',allow('admin'),async(req,res)=>{
  const id=z.string().regex(/^\d{1,18}$/).parse(req.params.id);
  await transaction(async client=>{
    const {rowCount}=await client.query(`UPDATE integration_outbox SET failed_at=NULL,failure=NULL,enqueued_at=NULL,
      recovery_count=recovery_count+1 WHERE id=$1 AND failed_at IS NOT NULL AND processed_at IS NULL`,[id]);
    if(!rowCount)throw new HttpError(409,'Failed event unavailable');
    await audit(res.locals.requestId,res.locals.actor.id,'integration_retry_requested','integration',id,client);
  });
  res.status(204).end();
});
integrations.get('/payroll/:id/export',allow('payroll','admin'),async(req,res)=>{
  const id=z.coerce.number().int().min(1).max(2147483647).parse(req.params.id);
  const {rows}=await pool.query(`SELECT p.employee_code,p.result->>'net' AS net,
    p.result->>'gross' AS gross,p.result->>'total_deductions' AS deductions
    FROM payroll_items p JOIN payroll_runs r ON r.id=p.run_id WHERE p.run_id=$1 AND r.state='executed'
    ORDER BY p.employee_code`,[id]);
  if(!rows.length)throw new HttpError(404,'Executed payroll export unavailable');
  if(rows.some(r=>!/^[A-Z0-9-]+$/.test(r.employee_code)||![r.net,r.gross,r.deductions].every(n=>typeof n==='string'&&/^\d+\.\d{2}$/.test(n))))
    throw new HttpError(409,'Payroll records failed export validation');
  const cents=(value:string)=>BigInt(value.replace('.',''));
  if(rows.some(r=>cents(r.gross)-cents(r.deductions)!==cents(r.net)))
    throw new HttpError(409,'Payroll records did not reconcile');
  const total=rows.reduce((sum,r)=>sum+cents(r.net),0n).toString().padStart(3,'0');
  await audit(res.locals.requestId,res.locals.actor.id,'mock_payroll_exported','payroll_run',id);
  res.attachment('mock-payroll-'+id+'.csv').type('text/csv').send(
    ['mode,employee_code,net',...rows.map(r=>'MOCK,'+r.employee_code+','+r.net),
      'MOCK,TOTAL,'+total.slice(0,-2)+'.'+total.slice(-2)].join('\r\n')+'\r\n');
});

