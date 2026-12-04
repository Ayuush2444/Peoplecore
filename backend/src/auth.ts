import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool, required, transaction } from './db.js';
import { HttpError, audit } from './http.js';
import { verifyPassword } from './password.js';

type Role = 'employee' | 'manager' | 'hr' | 'payroll' | 'admin';
export type Actor = { id: number; employee_id: number; role: Role; session_id: string };
const secret = required('JWT_SECRET');
if (secret.length < 32) throw new Error('JWT_SECRET must have at least 32 characters');

const scope = { issuer: 'peoplecore-api', audience: 'peoplecore-web' };
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const newRefresh = () => randomBytes(32).toString('base64url');
const access = (id: string) => jwt.sign({ sid: id }, secret, { ...scope, expiresIn: '15m' });
const loginInput = z.object({ email: z.email(), password: z.string().min(1).max(200) }).strict();

export const authenticate: RequestHandler = async (req, res, next) => {
  const match = /^Bearer ([^ ]+)$/.exec(req.get('authorization') ?? '');
  if (!match) throw new HttpError(401, 'Sign in required');
  let sessionId: string;
  try {
    const claims = jwt.verify(match[1], secret, { ...scope, algorithms: ['HS256'] });
    sessionId = z.uuid().parse(typeof claims === 'string' ? null : claims.sid);
  } catch {
    throw new HttpError(401, 'Invalid or expired access token');
  }

  const { rows: [actor] } = await pool.query<Actor>(`
    SELECT a.id,a.employee_id,a.role,s.id AS session_id FROM sessions s
    JOIN accounts a ON a.id = s.account_id JOIN employees e ON e.id = a.employee_id
    WHERE s.id = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
    AND a.enabled AND e.status <> 'exited'
  `, [sessionId]);
  if (!actor) throw new HttpError(401, 'Session unavailable');
  res.locals.actor = actor;
  next();
};

export function allow(...roles: Role[]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes((res.locals.actor as Actor).role)) throw new HttpError(403, 'Access denied');
    next();
  };
}

export const auth = Router();
const credentialLimit=rateLimit({
  windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_req, _res, next) => next(new HttpError(429, 'Too many authentication requests')),
});

auth.post('/login', credentialLimit, async (req, res) => {
  const { email, password } = loginInput.parse(req.body);
  const { rows: [account] } = await pool.query(`
    SELECT a.id,a.employee_id,a.role,a.password_hash,a.enabled,e.status
    FROM accounts a JOIN employees e ON e.id=a.employee_id WHERE e.email=$1
  `, [email.toLowerCase()]);
  const verified = await verifyPassword(password, account?.password_hash);
  if (!verified || !account?.enabled || account.status === 'exited') {
    await audit(res.locals.requestId, account?.id ?? null, 'login_failed', 'account', null);
    throw new HttpError(401, 'Invalid credentials');
  }
  const sessionId = randomUUID();
  const refreshToken = newRefresh();
  await transaction(async (client) => {
    await client.query(`INSERT INTO sessions(id,account_id,refresh_hash,expires_at)
      VALUES ($1,$2,$3,now() + interval '7 days')`, [sessionId, account.id, digest(refreshToken)]);
    await audit(res.locals.requestId, account.id, 'login', 'session', sessionId, client);
  });
  res.json({ data: { accessToken: access(sessionId), refreshToken,
    role: account.role, employeeId: account.employee_id } });
});

auth.post('/refresh', credentialLimit, async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().regex(/^[\w-]{43}$/) }).strict().parse(req.body);
  const replacement = newRefresh();
  const session = await transaction(async (client) => {
    const { rows: [record] } = await client.query(`
      UPDATE sessions s SET refresh_hash = $1 FROM accounts a JOIN employees e ON e.id=a.employee_id
      WHERE s.refresh_hash = $2 AND s.revoked_at IS NULL AND s.expires_at > now()
      AND a.id=s.account_id AND a.enabled AND e.status <> 'exited' RETURNING s.id,s.account_id
    `, [digest(replacement), digest(refreshToken)]);
    if (!record) throw new HttpError(401, 'Invalid or expired refresh token');
    await audit(res.locals.requestId, record.account_id, 'refresh', 'session', record.id, client);
    return record;
  });
  res.json({ data: { accessToken: access(session.id), refreshToken: replacement } });
});

auth.post('/logout', authenticate, async (_req, res) => {
  const actor: Actor = res.locals.actor;
  await transaction(async (client) => {
    await client.query('UPDATE sessions SET revoked_at=now() WHERE id=$1', [actor.session_id]);
    await audit(res.locals.requestId, actor.id, 'logout', 'session', actor.session_id, client);
  });
  res.status(204).end();
});

auth.get('/me', authenticate, (_req, res) => {
  const { id, employee_id, role }: Actor = res.locals.actor;
  res.json({ data: { id, employeeId: employee_id, role } });
});

