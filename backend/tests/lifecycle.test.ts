import { after,test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool,required } from '../src/db.js';

after(()=>pool.end());
const api=request(app);
async function auth(role:string){
  const {body:{data}}=await api.post('/api/v1/auth/login')
    .send({email:role+'@peoplecore.test',password:required('DEMO_PASSWORD')}).expect(200);
  return {Authorization:'Bearer '+data.accessToken};
}
test('onboarding requires verified checklist and records employment history',async()=>{
  const [hr,admin]=await Promise.all([auth('hr'),auth('admin')]);
  const {rows:[catalog]}=await pool.query(`SELECT (SELECT min(id) FROM departments) AS department,
    (SELECT min(id) FROM designations) AS designation`);
  const code='CASE-'+crypto.randomUUID().slice(0,8).toUpperCase();
  const email=code.toLowerCase()+'@peoplecore.test';
  const {body:{data:employee}}=await api.post('/api/v1/employees').set(hr).send({
    code,name:'Synthetic New Joiner',email,departmentId:catalog.department,designationId:catalog.designation,
    managerId:null,joinedOn:'2026-06-01',
  }).expect(201);
  let lifecycleId:number|undefined;
  let accountId:number|undefined;
  try {
    await api.post('/api/v1/accounts').set(hr).send({employeeId:employee.id,role:'employee'}).expect(403);
    const {body:{data:account}}=await api.post('/api/v1/accounts').set(admin)
      .send({employeeId:employee.id,role:'employee'}).expect(201);
    accountId=account.id;
    await api.post('/api/v1/auth/login').send({email,password:account.password}).expect(200);
    const {body:{data:item}}=await api.post('/api/v1/lifecycle').set(hr)
      .send({kind:'onboarding',employeeId:employee.id,effectiveDay:'2026-06-01'}).expect(201);
    lifecycleId=item.id;
    const action=(payload:object)=>api.post('/api/v1/lifecycle/'+lifecycleId+'/action').set(hr).send(payload);
    await action({action:'advance'}).expect(409);
    const {rows:tasks}=await pool.query('SELECT id FROM lifecycle_tasks WHERE case_id=$1',[lifecycleId]);
    assert.equal(tasks.length,3);
    for(const task of tasks)await action({action:'complete-task',taskId:task.id}).expect(200);
    await action({action:'advance'}).expect(200);
    const {body:{data:history}}=await api.get('/api/v1/employees/'+employee.id+'/history').set(hr).expect(200);
    assert.equal(history[0].before_state.status,'onboarding');
    assert.equal(history[0].after_state.status,'active');
  } finally {
    if(lifecycleId){
      await pool.query('DELETE FROM lifecycle_tasks WHERE case_id=$1',[lifecycleId]);
      await pool.query('DELETE FROM lifecycle_cases WHERE id=$1',[lifecycleId]);
    }
    if(accountId){
      await pool.query('UPDATE audit_events SET actor_id=NULL WHERE actor_id=$1',[accountId]);
      await pool.query('DELETE FROM sessions WHERE account_id=$1',[accountId]);
      await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);
    }
    await pool.query('DELETE FROM employee_history WHERE employee_id=$1',[employee.id]);
    await pool.query('DELETE FROM employees WHERE id=$1',[employee.id]);
  }
});

