import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, required } from '../src/db.js';

after(() => pool.end());
const api = request(app);
const root = '/api/v1';
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function login(role: string) {
  const response = await api.post(root + '/auth/login')
    .send({ email: `${role}@peoplecore.test`, password: required('DEMO_PASSWORD') }).expect(200);
  assert.equal(response.body.data.role, role);
  return response.body.data;
}

test('PostgreSQL readiness and correlation header on unauthorized requests', async () => {
  await api.get('/ready').expect(200);
  const response = await api.get(root + '/employees').expect(401);
  assert.equal(response.body.requestId, response.headers['x-request-id']);
});

test('all five roles receive only their authorized directory scope', async () => {
  const hr = await login('hr');
  const admin = await login('admin');
  const employee = await login('employee');
  const manager = await login('manager');
  const payroll = await login('payroll');

  const list = (token: string) => api.get(root + '/employees?limit=1').set(bearer(token)).expect(200);
  assert.equal((await list(employee.accessToken)).body.meta.total, 1);
  assert.equal((await list(payroll.accessToken)).body.meta.total, 1);
  assert.equal((await list(manager.accessToken)).body.meta.total, 2);
  const page = (await list(hr.accessToken)).body;
  assert.equal(page.data.length, 1);
  assert.ok(page.meta.total >= 5);
  await api.get(root + '/employees/' + hr.employeeId).set(bearer(manager.accessToken)).expect(404);
  await api.get(root + '/employees?sort=invalid').set(bearer(hr.accessToken)).expect(400);
  await api.post(root + '/employees').set(bearer(manager.accessToken)).send({}).expect(403);
  await api.post(root + '/employees').set(bearer(hr.accessToken)).send({ role: 'admin' }).expect(400);
  await api.get(root + '/audit').set(bearer(hr.accessToken)).expect(403);
  const audit = await api.get(root + '/audit').set(bearer(admin.accessToken)).expect(200);
  assert.ok(audit.body.data.some((event: { action: string }) => event.action === 'login'));
});

test('refresh rotation permits one concurrent use and logout revokes access', async () => {
  const session = await login('employee');
  const results = await Promise.all([1, 2].map(() =>
    api.post(root + '/auth/refresh').send({ refreshToken: session.refreshToken })));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 401]);
  const replacement = results.find((result) => result.status === 200)!.body.data;
  await api.post(root + '/auth/logout').set(bearer(replacement.accessToken)).expect(204);
  await api.get(root + '/auth/me').set(bearer(session.accessToken)).expect(401);
  await api.post(root + '/auth/refresh').send({ refreshToken: replacement.refreshToken }).expect(401);
});


test('successful refresh rotation does not spend the failed-credential quota',async()=>{
  let session=await login('employee');
  for(let attempt=0;attempt<63;attempt++){
    const {body:{data}}=await api.post(root+'/auth/refresh').send({refreshToken:session.refreshToken}).expect(200);
    session=data;
  }
  await api.post(root+'/auth/logout').set(bearer(session.accessToken)).expect(204);
});
