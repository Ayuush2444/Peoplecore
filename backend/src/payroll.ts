import { streamPayslip } from './payslip.js';
import { adjustments } from './payroll-adjustments.js';
import { Router } from 'express';
import { z } from 'zod';
import { allow, type Actor } from './auth.js';
import { pool, transaction } from './db.js';
import { HttpError, audit } from './http.js';

export const payroll = Router();
const id = z.coerce.number().int().min(1).max(2147483647);
const decimal = z.string().regex(/^\d{1,14}(\.\d{1,2})?$/);
const line = z.object({ label:z.string().trim().min(1).max(80),amount:decimal }).strict();
const components = z.object({
  basic:decimal,
  allowances:z.array(line).max(100).default([]),
  bonuses:z.array(line).max(100).default([]),
  deductions:z.array(line).max(100).default([]),
  overtime_rate:decimal.default('0.00'),
  tax_rate:z.string().regex(/^(0(\.\d{1,6})?|1(\.0{1,6})?)$/).default('0'),
}).strict();
const calculator = process.env.PAYROLL_URL ?? 'http://127.0.0.1:8317';

payroll.get('/payslips', async (_req,res) => {
  const actor:Actor = res.locals.actor;
  const { rows } = await pool.query(`SELECT p.run_id,p.employee_id,p.employee_name,p.employee_code,
    r.start_day::text,r.end_day::text,p.result FROM payroll_items p JOIN payroll_runs r ON r.id=p.run_id
    WHERE r.state='executed' AND (p.employee_id=$1 OR $2 IN ('payroll','admin'))
    ORDER BY p.run_id DESC,p.employee_id LIMIT 100`,[actor.employee_id,actor.role]);
  res.json({ data:rows });
});

payroll.get('/payslips/:runId/:employeeId/pdf', async (req,res) => {
  const actor:Actor=res.locals.actor;
  const runId=id.parse(req.params.runId);
  const employeeId=id.parse(req.params.employeeId);
  const {rows:[slip]}=await pool.query(`SELECT p.employee_name,p.employee_code,p.result,r.start_day::text,r.end_day::text
    FROM payroll_items p JOIN payroll_runs r ON r.id=p.run_id WHERE r.state='executed'
    AND p.run_id=$1 AND p.employee_id=$2 AND ($2=$3 OR $4 IN ('payroll','admin'))`,
  [runId,employeeId,actor.employee_id,actor.role]);
  if(!slip) throw new HttpError(404,'Payslip unavailable');
  await audit(res.locals.requestId,actor.id,'payslip_downloaded','payroll_run',runId);
  streamPayslip(res,slip,'payslip-'+runId+'-'+employeeId+'.pdf');
});

payroll.use('/adjustments',adjustments);
payroll.use(allow('payroll','admin'));
payroll.get('/runs',async (_req,res) => {
  const { rows } = await pool.query(`SELECT r.id,r.start_day::text,r.end_day::text,r.state,r.prepared_by,
      r.approved_by,r.executed_at,count(p.employee_id)::int AS employees
    FROM payroll_runs r LEFT JOIN payroll_items p ON p.run_id=r.id
    GROUP BY r.id ORDER BY r.start_day DESC LIMIT 100`);
  res.json({ data:rows });
});

payroll.post('/salary-revisions',async (req,res) => {
  const actor:Actor=res.locals.actor;
  const p=z.object({ employeeId:id,effectiveOn:z.iso.date(),components }).strict().parse(req.body);
  const row=await transaction(async client=>{
    const {rows:[revision]}=await client.query(`INSERT INTO salary_revisions(employee_id,effective_on,components)
      VALUES ($1,$2,$3) RETURNING id,employee_id,effective_on`,[p.employeeId,p.effectiveOn,p.components]);
    await audit(res.locals.requestId,actor.id,'salary_revised','salary_revision',revision.id,client);
    return revision;
  });
  res.status(201).json({ data:row });
});

payroll.post('/runs',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({start:z.iso.date(),end:z.iso.date()}).strict().parse(req.body);
  const duration=(Date.parse(p.end)-Date.parse(p.start))/86400000+1;
  if(duration<1||duration>366) throw new HttpError(422,'Payroll period must span 1 to 366 days');
  const row=await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(721373)');
    const {rows:[run]}=await client.query(`INSERT INTO payroll_runs(start_day,end_day,prepared_by)
      VALUES ($1,$2,$3) RETURNING id,state`,[p.start,p.end,actor.id]);
    const {rows}=await client.query(`SELECT e.id,e.name,e.code,s.components,
      (SELECT count(*)::int FROM generate_series($1::date,$2::date,interval '1 day') AS d(day)
        WHERE extract(isodow FROM d.day)<6 AND NOT EXISTS(SELECT FROM holidays h WHERE h.day=d.day::date)) AS payable_days,
      (SELECT count(*)::text FROM generate_series($1::date,$2::date,interval '1 day') AS d(day)
        WHERE extract(isodow FROM d.day)<6 AND NOT EXISTS(SELECT FROM holidays h WHERE h.day=d.day::date)
        AND EXISTS(SELECT FROM leave_requests l JOIN leave_types t ON t.id=l.type_id
          WHERE l.employee_id=e.id AND l.state='approved' AND NOT t.paid AND d.day::date BETWEEN l.start_day AND l.end_day)) AS unpaid_days,
      (SELECT round(coalesce(sum(extract(epoch FROM a.clock_out-greatest(a.clock_in,sh.ends_at)))
          FILTER(WHERE a.clock_out>greatest(a.clock_in,sh.ends_at)),0)/3600,3)::text
        FROM attendance a JOIN shift_assignments sh ON sh.id=a.assignment_id
        WHERE a.employee_id=e.id AND sh.work_day BETWEEN $1::date AND $2::date) AS overtime_hours
      FROM employees e LEFT JOIN LATERAL (SELECT components FROM salary_revisions s WHERE s.employee_id=e.id
        AND s.effective_on<=$2::date ORDER BY s.effective_on DESC LIMIT 1) s ON true
      WHERE e.joined_on<=$2::date AND (e.exited_on IS NULL OR e.exited_on>=$1::date) AND e.status<>'onboarding'
      ORDER BY e.id`,[p.start,p.end]);
    if(!rows.length||rows.some(r=>!r.components||!r.payable_days))
      throw new HttpError(422,'Pay period requires payable days and a salary for every eligible employee');
    const {rows:corrections}=await client.query(`SELECT id,employee_id,kind,amount::text
      FROM payroll_adjustments WHERE approved_by IS NOT NULL AND applied_run_id IS NULL
        AND effective_on BETWEEN $1::date AND $2::date ORDER BY id FOR UPDATE`,[p.start,p.end]);
    const eligible=new Set(rows.map(employee=>employee.id));
    if(corrections.some(correction=>!eligible.has(correction.employee_id)))
      throw new HttpError(422,'An approved correction refers to an employee outside this payroll period');
    for(const employee of rows) {
      const items=corrections.filter(correction=>correction.employee_id===employee.id);
      const added=(kind:string)=>items.filter(item=>item.kind===kind)
        .map(item=>({label:'Correction #'+item.id,amount:item.amount}));
      const input={...employee.components,start:p.start,end:p.end,payable_days:employee.payable_days,
        unpaid_days:employee.unpaid_days,overtime_hours:employee.overtime_hours,
        bonuses:[...(employee.components.bonuses??[]),...added('earning')],
        deductions:[...(employee.components.deductions??[]),...added('deduction')]};
      await client.query(`INSERT INTO payroll_items(run_id,employee_id,employee_name,employee_code,input)
        VALUES ($1,$2,$3,$4,$5)`,[run.id,employee.id,employee.name,employee.code,input]);
    }
    await client.query('UPDATE payroll_adjustments SET applied_run_id=$1 WHERE id=ANY($2::integer[])',[run.id,corrections.map(correction=>correction.id)]);
    await audit(res.locals.requestId,actor.id,'payroll_prepared','payroll_run',run.id,client);
    return {...run,employees:rows.length};
  });
  res.status(201).json({ data:row });
});

payroll.post('/runs/:id/approve',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const runId=id.parse(req.params.id);
  await transaction(async client=>{
    const {rowCount}=await client.query(`UPDATE payroll_runs SET state='approved',approved_by=$2
      WHERE id=$1 AND state='prepared' AND prepared_by<>$2`,[runId,actor.id]);
    if(!rowCount) throw new HttpError(409,'Approval requires a prepared run and a different approver');
    await audit(res.locals.requestId,actor.id,'payroll_approved','payroll_run',runId,client);
  });
  res.json({data:{id:runId,state:'approved'}});
});

const resultSchema=z.object({
  gross:decimal,total_deductions:decimal,net:decimal,
  earnings:z.array(line),deductions:z.array(line),ruleset:z.literal('demo-v1'),
});
payroll.post('/runs/:id/execute',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const runId=id.parse(req.params.id);
  const {rows:[run]}=await pool.query('SELECT state FROM payroll_runs WHERE id=$1',[runId]);
  if(!run) throw new HttpError(404,'Payroll run unavailable');
  if(run.state==='executed') { res.json({data:{id:runId,state:'executed',replayed:true}}); return; }
  if(run.state!=='approved') throw new HttpError(409,'Approve this run before execution');
  const {rows}=await pool.query('SELECT employee_id,input FROM payroll_items WHERE run_id=$1 ORDER BY employee_id',[runId]);
  const results: { employeeId:number; result:z.infer<typeof resultSchema> }[]=[];
  for(const item of rows) {
    try {
      const response=await fetch(calculator+'/api/v1/calculate',{method:'POST',
        headers:{'content-type':'application/json','x-request-id':res.locals.requestId},
        body:JSON.stringify(item.input),signal:AbortSignal.timeout(4500)});
      if(response.status===422) throw new HttpError(422,'Payroll inputs were rejected by the calculator');
      if(!response.ok) throw new Error('Calculator returned an error');
      results.push({employeeId:item.employee_id,result:resultSchema.parse(await response.json())});
    } catch(error) {
      if(error instanceof HttpError) throw error;
      throw new HttpError(503,'Payroll calculator unavailable or returned an invalid result');
    }
  }
  const replayed=await transaction(async client=>{
    const updated=await client.query(`UPDATE payroll_runs SET state='executed',executed_at=now()
      WHERE id=$1 AND state='approved'`,[runId]);
    if(!updated.rowCount) return true;
    for(const item of results) await client.query('UPDATE payroll_items SET result=$3 WHERE run_id=$1 AND employee_id=$2',
      [runId,item.employeeId,item.result]);
    await audit(res.locals.requestId,actor.id,'payroll_executed','payroll_run',runId,client);
    return false;
  });
  res.json({data:{id:runId,state:'executed',replayed}});
});

