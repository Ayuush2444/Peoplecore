import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

process.env.PAYROLL_URL='http://127.0.0.1:18317';
const {app}=await import('../src/app.js');
const {pool,required}=await import('../src/db.js');
const {default:request}=await import('supertest');
const api=request(app);
const root='/api/v1/payroll';
const base=fileURLToPath(new URL('../../',import.meta.url));
after(()=>pool.end());

async function login(role:string) {
  const res=await api.post('/api/v1/auth/login')
    .send({email:role+'@peoplecore.test',password:required('DEMO_PASSWORD')}).expect(200);
  return { Authorization:'Bearer '+res.body.data.accessToken };
}

test('calculator outage leaves the run approved and concurrent retry commits exactly once',async()=>{
  const [specialist,admin,manager,employee]=await Promise.all(['payroll','admin','manager','employee'].map(login));
  const prepare=()=>api.post(root+'/runs').set(specialist).send({start:'2025-02-01',end:'2025-02-28'});
  await api.get(root+'/runs').set(manager).expect(403);
  const {body:{data:run}}=await prepare().expect(201);
  let service:ReturnType<typeof spawn>|undefined;
  let correctionId:number|undefined;
  let correctionRunId:number|undefined;
  try {
    await prepare().expect(409);
    const action=(name:string,headers:Record<string,string>)=>api.post(root+'/runs/'+run.id+'/'+name).set(headers).send({});
    await action('approve',specialist).expect(409);
    await action('approve',admin).expect(200);
    await action('execute',specialist).expect(503);
    assert.equal((await pool.query('SELECT state FROM payroll_runs WHERE id=$1',[run.id])).rows[0].state,'approved');
    assert.equal((await pool.query('SELECT count(result)::int AS count FROM payroll_items WHERE run_id=$1',[run.id])).rows[0].count,0);

    service=spawn(fileURLToPath(new URL('../../.venv/Scripts/python.exe',import.meta.url)),
      ['-m','uvicorn','services.payroll.main:app','--host','127.0.0.1','--port','18317'],
      {cwd:base,stdio:'ignore',windowsHide:true});
    let started=false;
    for(let attempt=0;attempt<40;attempt++){
      if(service.exitCode!==null) throw new Error('Payroll service exited during startup');
      try { started=(await fetch(process.env.PAYROLL_URL+'/health')).ok; } catch {}
      if(started) break;
      await pause(200);
    }
    assert.ok(started,'Payroll service became ready');
    const executions=await Promise.all([action('execute',specialist),action('execute',specialist)]);
    assert.deepEqual(executions.map(r=>r.status),[200,200]);
    assert.deepEqual(executions.map(r=>r.body.data.replayed).sort(),[false,true]);
    const {rows:[counts]}=await pool.query(`SELECT count(*)::int AS items,count(result)::int AS results
      FROM payroll_items WHERE run_id=$1`,[run.id]);
    assert.deepEqual(counts,{items:run.employees,results:run.employees});
    const {body:{data:slips}}=await api.get(root+'/payslips').set(employee).expect(200);
    const matches=slips.filter((slip:{run_id:number})=>slip.run_id===run.id);
    assert.equal(matches.length,1);
    assert.equal(matches[0].result.net,'4410.00');
    const {body:{data:adjustment}}=await api.post(root+'/adjustments').set(specialist)
      .send({runId:run.id,employeeId:matches[0].employee_id,effectiveOn:'2025-04-01',kind:'earning',
        amount:'25.00',reason:'Synthetic corrected allowance'}).expect(201);
    correctionId=adjustment.id;
    await api.post(root+'/adjustments/'+correctionId+'/approve').set(specialist).send({}).expect(409);
    await api.post(root+'/adjustments/'+correctionId+'/approve').set(admin).send({}).expect(204);
    const {body:{data:next}}=await api.post(root+'/runs').set(specialist)
      .send({start:'2025-04-01',end:'2025-04-30'}).expect(201);
    correctionRunId=next.id;
    const {rows:[snapshot]}=await pool.query('SELECT input FROM payroll_items WHERE run_id=$1 AND employee_id=$2',
      [correctionRunId,matches[0].employee_id]);
    assert.deepEqual(snapshot.input.bonuses,[{label:'Correction #'+correctionId,amount:'25.00'}]);
    assert.equal((await pool.query('SELECT applied_run_id FROM payroll_adjustments WHERE id=$1',[correctionId])).rows[0].applied_run_id,correctionRunId);
  } finally {
    if(service && service.exitCode===null) {
      const exited=once(service,'exit');
      service.kill();
      await exited;
    }
    if(correctionId)await pool.query('DELETE FROM payroll_adjustments WHERE id=$1',[correctionId]);
    if(correctionRunId){
      await pool.query('DELETE FROM payroll_items WHERE run_id=$1',[correctionRunId]);
      await pool.query('DELETE FROM payroll_runs WHERE id=$1',[correctionRunId]);
    }
    await pool.query('DELETE FROM payroll_items WHERE run_id=$1',[run.id]);
    await pool.query('DELETE FROM payroll_runs WHERE id=$1',[run.id]);
  }
});

