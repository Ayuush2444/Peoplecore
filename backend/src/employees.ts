import { Router } from 'express';
import { z } from 'zod';
import { allow, type Actor } from './auth.js';
import { pool, transaction } from './db.js';
import { audit, HttpError } from './http.js';

export const employees = Router();
const id = z.coerce.number().int().min(1).max(2147483647);
const status = z.enum(['onboarding', 'active', 'exited']);
const directoryQuery = z.object({
  search: z.string().trim().max(100).default(''),
  departmentId: id.optional(),
  status: status.optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(['name', 'joined']).default('name'),
}).strict();

const draft = z.object({
  code: z.string().regex(/^[A-Z0-9-]{2,24}$/),
  name: z.string().trim().min(1).max(160),
  email: z.email().transform((email) => email.toLowerCase()),
  departmentId: id,
  designationId: id,
  managerId: id.nullable(),
  joinedOn: z.iso.date(),
}).strict();

const profile = `e.id,e.code,e.name,e.email,e.department_id,d.name AS department,
  e.designation_id,t.name AS designation,e.team_id,e.manager_id,e.joined_on,e.exited_on,e.status`;
const directoryJoin = `FROM employees e JOIN departments d ON d.id=e.department_id
  JOIN designations t ON t.id=e.designation_id`;
const visibility = `($1 IN ('hr','admin') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2))`;

employees.get('/', async (req, res) => {
  const actor: Actor = res.locals.actor;
  const q = directoryQuery.parse(req.query);
  const params = [actor.role, actor.employee_id, q.search, q.departmentId ?? null, q.status ?? null];
  const filter = `WHERE ${visibility} AND ($3='' OR strpos(lower(e.name),lower($3))>0
    OR strpos(lower(e.code),lower($3))>0) AND ($4::int IS NULL OR e.department_id=$4)
    AND ($5::text IS NULL OR e.status=$5)`;
  const order = q.sort === 'name' ? 'e.name,e.id' : 'e.joined_on DESC,e.id';
  const page = await transaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [{ total }] } = await client.query(
      `SELECT count(*)::int AS total ${directoryJoin} ${filter}`, params);
    const { rows } = await client.query(`SELECT ${profile} ${directoryJoin} ${filter}
      ORDER BY ${order} LIMIT $6 OFFSET $7`, [...params, q.limit, (q.page - 1) * q.limit]);
    return { data: rows, meta: { total, page: q.page, limit: q.limit } };
  });
  res.json(page);
});

employees.get('/:id', async (req, res) => {
  const actor: Actor = res.locals.actor;
  const { rows: [employee] } = await pool.query(`SELECT ${profile} ${directoryJoin}
    WHERE ${visibility} AND e.id=$3`, [actor.role, actor.employee_id, id.parse(req.params.id)]);
  if (!employee) throw new HttpError(404, 'Employee unavailable');
  res.json({ data: employee });
});

employees.post('/', allow('hr', 'admin'), async (req, res) => {
  const actor: Actor = res.locals.actor;
  const input = draft.parse(req.body);
  const employee = await transaction(async (client) => {
    const { rows: [record] } = await client.query(`
      INSERT INTO employees(code,name,email,department_id,designation_id,manager_id,joined_on,status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'onboarding') RETURNING id,code,name,status
    `, [input.code, input.name, input.email, input.departmentId, input.designationId, input.managerId, input.joinedOn]);
    await audit(res.locals.requestId, actor.id, 'employee_created', 'employee', record.id, client);
    return record;
  });
  res.status(201).json({ data: employee });
});

