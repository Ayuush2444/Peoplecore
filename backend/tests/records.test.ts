import { after,test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool,required } from '../src/db.js';

const api=request(app);
const root='/api/v1/records';
after(()=>pool.end());
async function role(name:string) {
  const response=await api.post('/api/v1/auth/login').send({email:name+'@peoplecore.test',password:required('DEMO_PASSWORD')}).expect(200);
  return { headers:{Authorization:'Bearer '+response.body.data.accessToken},id:response.body.data.employeeId };
}

test('employee document retrieval is scoped and upload rejects mismatched types',async()=>{
  const [employee,manager,hr]=await Promise.all(['employee','manager','hr'].map(role));
  const png=Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082','hex');
  await api.post(root+'/documents').set(employee.headers).send({name:'demo.pdf',category:'identity',data:png.toString('base64')}).expect(422);
  await api.post(root+'/documents').set(employee.headers).send({employeeId:hr.id,name:'demo.png',category:'identity',data:png.toString('base64')}).expect(403);
  const response=await api.post(root+'/documents').set(employee.headers)
    .send({name:'synthetic-assessment.png',category:'identity',data:png.toString('base64')}).expect(201);
  const id=response.body.data.id;
  try {
    const path=root+'/documents/'+id+'/file';
    await api.get(path).set(manager.headers).expect(404);
    await api.get(path).expect(401);
    const got=await api.get(path).set(hr.headers).expect('Content-Type',/octet-stream/).expect(200);
    assert.deepEqual(got.body,png);
  } finally {await pool.query('DELETE FROM employee_documents WHERE id=$1',[id]);}
});

test('performance workflow enforces employee, manager and HR stages',async()=>{
  const [employee,manager,hr]=await Promise.all(['employee','manager','hr'].map(role));
  const {body:{data:cycle}}=await api.post(root+'/review-cycles').set(hr.headers)
    .send({name:'Synthetic test '+crypto.randomUUID(),starts:'2199-01-01',ends:'2199-12-31'}).expect(201);
  try {
    const {body:{data:review}}=await api.post(root+'/reviews').set(manager.headers)
      .send({cycleId:cycle.id,employeeId:employee.id,goal:'Complete synthetic assessment goal'}).expect(201);
    const action=(headers:Record<string,string>,payload:object)=>api.post(root+'/reviews/'+review.id+'/action').set(headers).send(payload);
    await action(manager.headers,{action:'assess',content:'Out of scope'}).expect(403);
    await action(employee.headers,{action:'assess',content:'Goal met with evidence'}).expect(200);
    await action(manager.headers,{action:'feedback',content:'Goal verified',rating:4}).expect(200);
    await action(hr.headers,{action:'approve'}).expect(200);
    const {rows:[record]}=await pool.query('SELECT state,rating FROM reviews WHERE id=$1',[review.id]);
    assert.deepEqual(record,{state:'complete',rating:4});
  }finally{
    await pool.query('DELETE FROM reviews WHERE cycle_id=$1',[cycle.id]);
    await pool.query('DELETE FROM review_cycles WHERE id=$1',[cycle.id]);
  }
});

