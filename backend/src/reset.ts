import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { allow,authenticate } from './auth.js';
import { hashPassword } from './password.js';
import { transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const reset=Router();
reset.use(rateLimit({windowMs:15*60*1000,limit:15,
  handler:(_req,_res,next)=>next(new HttpError(429,'Too many reset requests'))}));
reset.post('/issue',authenticate,allow('admin'),async(req,res)=>{
  const {email}=z.object({email:z.email()}).strict().parse(req.body);
  const code=randomUUID();
  await transaction(async client=>{
    const {rows:[target]}=await client.query(`SELECT a.id FROM accounts a JOIN employees e ON e.id=a.employee_id
      WHERE e.email=$1 AND a.enabled AND e.status<>'exited' FOR UPDATE OF a`,[email.toLowerCase()]);
    if(!target)throw new HttpError(404,'Active account unavailable');
    await client.query('UPDATE password_resets SET consumed_at=now() WHERE account_id=$1 AND consumed_at IS NULL',[target.id]);
    await client.query(`INSERT INTO password_resets(id,account_id,expires_at) VALUES ($1,$2,now()+interval '15 minutes')`,[code,target.id]);
    await audit(res.locals.requestId,res.locals.actor.id,'local_reset_issued','account',target.id,client);
  });
  res.status(201).json({data:{mode:'local-admin-preview',code}});
});
reset.post('/complete',async(req,res)=>{
  const {code,password}=z.object({code:z.uuid(),password:z.string().min(12).max(200)}).strict().parse(req.body);
  const digest=await hashPassword(password);
  await transaction(async client=>{
    const {rows:[record]}=await client.query(`SELECT a.id FROM accounts a JOIN password_resets r ON r.account_id=a.id
      WHERE r.id=$1 AND a.enabled FOR UPDATE OF a`,[code]);
    if(!record)throw new HttpError(400,'Reset code unavailable');
    const {rowCount}=await client.query(`UPDATE password_resets SET consumed_at=now()
      WHERE id=$1 AND expires_at>now() AND consumed_at IS NULL`,[code]);
    if(!rowCount)throw new HttpError(400,'Reset code unavailable');
    await client.query('UPDATE accounts SET password_hash=$2 WHERE id=$1',[record.id,digest]);
    await client.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL',[record.id]);
    await audit(res.locals.requestId,record.id,'password_reset_completed','account',record.id,client);
  });
  res.status(204).end();
});

