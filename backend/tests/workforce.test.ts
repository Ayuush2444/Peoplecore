import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, required } from '../src/db.js';

const api = request(app);
const root = '/api/v1/workforce';
const bearer = (token:string) => ({ Authorization:'Bearer '+token });
after(()=>pool.end());

async function login(role:string) {
  const { body:{ data } } = await api.post('/api/v1/auth/login')
    .send({email:role+'@peoplecore.test',password:required('DEMO_PASSWORD')}).expect(200);
  return data as { accessToken:string; employeeId:number };
}

test('leave exclusion, two-stage approval, concurrent deduction and cancellation refund',async()=>{
  const [employee,manager,hr] = await Promise.all(['employee','manager','hr'].map(login));
  const { rows:[type] } = await pool.query('SELECT id FROM leave_types WHERE paid ORDER BY id LIMIT 1');
  const year=2199;
  const params=[employee.employeeId,type.id,year];
  await pool.query('INSERT INTO leave_balances(employee_id,type_id,year,remaining) VALUES ($1,$2,$3,10)',params);
  const ids:number[]=[];
  try {
    const payload={typeId:type.id,start:'2199-06-03',end:'2199-06-07',reason:'Automated leave transaction test'};
    const create = () => api.post(root+'/leave').set(bearer(employee.accessToken)).send(payload);
    const responses=await Promise.all([create(),create()]);
    ids.push(...responses.filter(r=>r.status===201).map(r=>r.body.data.id));
    assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
    const row=responses.find(r=>r.status===201)!.body.data;
    assert.ok(row.days>0);
    const decide = (token:string,decision:string) =>
      api.post(root+'/leave/'+row.id+'/decision').set(bearer(token)).send({decision});
    await decide(hr.accessToken,'approve').expect(409);
    await decide(manager.accessToken,'approve').expect(200);
    const approvals=await Promise.all([decide(hr.accessToken,'approve'),decide(hr.accessToken,'approve')]);
    assert.deepEqual(approvals.map(r=>r.status).sort(),[200,409]);
    const remaining=async()=> (await pool.query(`SELECT remaining FROM leave_balances
      WHERE employee_id=$1 AND type_id=$2 AND year=$3`,params)).rows[0].remaining;
    assert.equal(await remaining(),10-row.days);
    await decide(employee.accessToken,'cancel').expect(200);
    assert.equal(await remaining(),10);
  } finally {
    await pool.query('DELETE FROM leave_requests WHERE id=ANY($1::integer[])',[ids]);
    await pool.query('DELETE FROM leave_balances WHERE employee_id=$1 AND type_id=$2 AND year=$3',params);
  }
});

test('overnight assignment creates a chronological UTC interval and rejects overlap',async()=>{
  const [hr,employee]=await Promise.all(['hr','employee'].map(login));
  const {rows:[shift]}=await pool.query("SELECT id FROM shifts WHERE name='Operations night'");
  const ids:number[]=[];
  try {
    const assign=(shiftId:number,date:string)=>api.post(root+'/shift-assignments')
      .set(bearer(hr.accessToken)).send({employeeId:employee.employeeId,shiftId,date});
    const result=await assign(shift.id,'2199-07-01').expect(201);
    ids.push(result.body.data.id);
    assert.equal(result.body.data.starts_at,'2199-07-01T16:30:00.000Z');
    assert.equal(result.body.data.ends_at,'2199-07-02T00:30:00.000Z');
    await assign(shift.id,'2199-07-01').expect(409);
    const {rows:[dayshift]}=await pool.query("SELECT id FROM shifts WHERE name='Operations day'");
    await api.post(root+'/shift-assignments/'+ids[0]+'/change').set(bearer(hr.accessToken)).send({shiftId:dayshift.id}).expect(200);
    const {body:{data:history}}=await api.get(root+'/shift-assignments/history').set(bearer(employee.accessToken)).expect(200);
    assert.ok(history.some((entry:{old_shift:string;new_shift:string})=>entry.old_shift==='Operations night'&&entry.new_shift==='Operations day'));
  } finally {
    await pool.query('DELETE FROM shift_assignment_history WHERE assignment_id=ANY($1::integer[])',[ids]);
    await pool.query('DELETE FROM shift_assignments WHERE id=ANY($1::integer[])',[ids]);
  }
});


test('manager resolves a synthetic clock discrepancy and duplicate decisions are rejected',async()=>{
  const [employee,manager,hr]=await Promise.all(['employee','manager','hr'].map(login));
  const {rows:[record]}=await pool.query(`INSERT INTO attendance(employee_id,clock_in,clock_out)
    VALUES($1,'2025-01-20T04:00:00Z','2025-01-20T13:00:00Z') RETURNING id`,[employee.employeeId]);
  let key:number|undefined;
  try{
    const correction='/api/v1/attendance-corrections';
    const {body:{data}}=await api.post(correction).set(bearer(employee.accessToken)).send({
      attendanceId:record.id,clockIn:'2025-01-20T04:15:00Z',clockOut:'2025-01-20T13:15:00Z',
      reason:'Synthetic attendance discrepancy',
    }).expect(201);
    key=data.id;
    const decision=(token:string)=>api.post(correction+'/'+key+'/decision').set(bearer(token)).send({decision:'approved'});
    await decision(employee.accessToken).expect(403);
    await decision(manager.accessToken).expect(200);
    await decision(hr.accessToken).expect(409);
    const {rows:[fixed]}=await pool.query('SELECT clock_in,clock_out FROM attendance WHERE id=$1',[record.id]);
    assert.equal(fixed.clock_in.toISOString(),'2025-01-20T04:15:00.000Z');
    assert.equal(fixed.clock_out.toISOString(),'2025-01-20T13:15:00.000Z');
  }finally{
    if(key)await pool.query('DELETE FROM attendance_corrections WHERE id=$1',[key]);
    await pool.query('DELETE FROM attendance WHERE id=$1',[record.id]);
  }
});
