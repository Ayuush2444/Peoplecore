import { randomUUID } from 'node:crypto';
import type { RequestHandler, ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import type { PoolClient } from 'pg';
import { pool } from './db.js';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const identify: RequestHandler = (_req, res, next) => {
  const requestId = randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
};

export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  const conflict = ['23505', '23503', '23514', '23P01'].includes(error.code);
  const invalid = error instanceof ZodError || error.type === 'entity.parse.failed';
  const status = error instanceof HttpError ? error.status
    : invalid ? 400 : conflict ? 409 : error.type === 'entity.too.large' ? 413 : 500;
  const message = error instanceof HttpError ? error.message
    : invalid ? 'Invalid request'
    : conflict ? 'Record conflicts with existing data or constraints'
    : status === 413 ? 'Request too large' : 'Unexpected server error';
  if (status === 500) console.error(JSON.stringify({
    requestId: res.locals.requestId, errorType: error.name, databaseCode: error.code,
  }));
  res.status(status).json({
    error: { message, ...(error instanceof ZodError && {
      fields: error.issues.map(({ path, message }) => ({ path, message })),
    }) }, requestId: res.locals.requestId,
  });
};

export async function audit(
  requestId: string, actor: number | null, action: string, entity: string,
  id: string | number | null, client: PoolClient | typeof pool = pool,
) {
  await client.query(`INSERT INTO audit_events(actor_id,action,entity,entity_id,request_id)
    VALUES ($1,$2,$3,$4,$5)`, [actor, action, entity, id, requestId]);
}

