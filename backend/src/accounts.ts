import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { allow,type Actor } from './auth.js';
import { pool,transaction } from './db.js';
import { audit,HttpError } from './http.js';
import { hashPassword } from './password.js';

export const accounts=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
const role=z.enum(['employee','manager','hr','payroll','admin']);
accounts.use(allow('admin'));
accounts.get('/',async(_req,res)=>{
  const {rows}=await pool.query(`SELECT a.id,a.role,a.enabled,e.id AS employee_id,e.name,e.code
    FROM accounts a JOIN employees e ON e.id=a.employee_id ORDER BY a.id DESC LIMIT 100`);
  res.json({data:rows});
});
accounts.post('/',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({employeeId:id,role}).strict().parse(req.body);
  const password=randomBytes(24).toString('base64url');
  const digest=await hashPassword(password);
  const row=await transaction(async client=>{
    const {rows:[item]}=await client.query(`INSERT INTO accounts(employee_id,password_hash,role)
      SELECT id,$2,$3 FROM employees WHERE id=$1 AND status<>'exited' RETURNING id,employee_id,role`,
    [p.employeeId,digest,p.role]);
    if(!item)throw new HttpError(404,'Employee unavailable');
    await audit(res.locals.requestId,actor.id,'account_provisioned','account',item.id,client);
    return item;
  });
  res.status(201).json({data:{...row,mode:'local-admin-preview',password}});
});
accounts.post('/:id/role',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const key=id.parse(req.params.id);
  const p=z.object({role}).strict().parse(req.body);
  if(key===actor.id)throw new HttpError(409,'An administrator cannot change their own role');
  const row=await transaction(async client=>{
    const {rows:[item]}=await client.query('UPDATE accounts SET role=$2 WHERE id=$1 RETURNING id,role',[key,p.role]);
    if(!item)throw new HttpError(404,'Account unavailable');
    await client.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL',[key]);
    await client.query(`INSERT INTO audit_events(actor_id,action,entity,entity_id,request_id,metadata)
      VALUES ($1,'account_role_changed','account',$2,$3,jsonb_build_object('role',$4::text))`,
    [actor.id,String(key),res.locals.requestId,p.role]);
    return item;
  });
  res.json({data:row});
});

