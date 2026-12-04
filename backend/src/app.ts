import { workforce } from './workforce.js';
import { lifecycle } from './lifecycle.js';
import { payroll } from './payroll.js';
import { analytics } from './analytics.js';
import { records } from './people-records.js';
import { integrations } from './integrations.js';
import { corrections } from './corrections.js';
import { organization } from './organization.js';
import { employeeChanges } from './employee-changes.js';
import { reset } from './reset.js';
import { accounts } from './accounts.js';
import { measure, metrics } from './monitoring.js';
import { apiDocs } from './api-docs.js';
import { scheduling } from './scheduling.js';
import { attendanceSummary } from './attendance-summary.js';
import express from 'express';
import helmet from 'helmet';
import { allow, auth, authenticate } from './auth.js';
import { employees } from './employees.js';
import { pool } from './db.js';
import { handleError, HttpError, identify } from './http.js';

export const app = express();
app.disable('x-powered-by');
app.use(identify, helmet(), measure);
app.use(apiDocs);
app.post('/api/v1/records/documents', authenticate, express.json({ limit: '1.5mb' }));
app.use(express.json({ limit: '64kb' }));
app.use('/api/v1', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/health', (_req, res) => { res.json({ status: 'up' }); });
app.get('/ready', async (_req, res) => {
  try {
    await pool.query('SELECT 1 FROM schema_migrations LIMIT 1');
    res.json({ status: 'ready' });
  } catch {
    throw new HttpError(503, 'Database unavailable');
  }
});
app.get('/api/v1/metrics', authenticate, allow('admin'), metrics);
app.use('/api/v1/auth/reset', reset);
app.use('/api/v1/auth', auth);
app.use('/api/v1/accounts', authenticate, accounts);
app.use('/api/v1/employees', authenticate, employees, employeeChanges);
app.use('/api/v1/workforce', authenticate, workforce);
app.use('/api/v1/workforce/shift-assignments', authenticate, scheduling);
app.use('/api/v1/attendance-summary', authenticate, attendanceSummary);
app.use('/api/v1/lifecycle', authenticate, lifecycle);
app.use('/api/v1/payroll', authenticate, payroll);
app.use('/api/v1/analytics', authenticate, analytics);
app.use('/api/v1/records', authenticate, records);
app.use('/api/v1/integrations', authenticate, integrations);
app.use('/api/v1/attendance-corrections', authenticate, corrections);
app.use('/api/v1/organization', authenticate, organization);
app.get('/api/v1/departments', authenticate, async (_req, res) => {
  const { rows } = await pool.query('SELECT id,name FROM departments ORDER BY name');
  res.json({ data: rows });
});
app.get('/api/v1/designations', authenticate, async (_req, res) => {
  const { rows } = await pool.query('SELECT id,name FROM designations ORDER BY name');
  res.json({ data: rows });
});
app.get('/api/v1/audit', authenticate, allow('admin'), async (_req, res) => {
  const { rows } = await pool.query(`SELECT id,actor_id,action,entity,entity_id,request_id,occurred_at
    FROM audit_events ORDER BY occurred_at DESC,id DESC LIMIT 100`);
  res.json({ data: rows });
});
app.use((_req, _res) => { throw new HttpError(404, 'Endpoint unavailable'); });
app.use(handleError);

