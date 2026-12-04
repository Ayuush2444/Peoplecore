import { Router } from 'express';
import { z } from 'zod';
import { allow, type Actor } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const organization=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
const name=z.string().trim().min(2).max(100);
organization.get('/',async(_req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows}=await pool.query(`SELECT e.id,e.name,e.manager_id,e.department_id,e.team_id,d.name AS department,
    d.head_id,t.name AS team,title.name AS designation FROM employees e JOIN departments d ON d.id=e.department_id
    JOIN designations title ON title.id=e.designation_id LEFT JOIN teams t ON t.id=e.team_id
    WHERE e.status<>'exited' AND ($1 IN ('hr','admin') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2))
    ORDER BY d.name,e.name LIMIT 500`,[actor.role,actor.employee_id]);
  res.json({data:rows});
});
organization.use(allow('hr','admin'));
organization.post('/departments',async(req,res)=>{
  const p=z.object({name,headId:id.nullable().default(null)}).strict().parse(req.body);
  const row=await transaction(async client=>{
    const {rows:[department]}=await client.query('INSERT INTO departments(name,head_id) VALUES ($1,$2) RETURNING *',[p.name,p.headId]);
    await audit(res.locals.requestId,res.locals.actor.id,'department_created','department',department.id,client);
    return department;
  });
  res.status(201).json({data:row});
});
organization.post('/designations',async(req,res)=>{
  const p=z.object({name}).strict().parse(req.body);
  const row=await transaction(async client=>{
    const {rows:[position]}=await client.query('INSERT INTO designations(name) VALUES ($1) RETURNING *',[p.name]);
    await audit(res.locals.requestId,res.locals.actor.id,'designation_created','designation',position.id,client);
    return position;
  });
  res.status(201).json({data:row});
});
organization.post('/teams',async(req,res)=>{
  const p=z.object({name,departmentId:id}).strict().parse(req.body);
  const row=await transaction(async client=>{
    const {rows:[team]}=await client.query('INSERT INTO teams(name,department_id) VALUES ($1,$2) RETURNING *',[p.name,p.departmentId]);
    await audit(res.locals.requestId,res.locals.actor.id,'team_created','team',team.id,client);
    return team;
  });
  res.status(201).json({data:row});
});
organization.post('/departments/:id/head',async(req,res)=>{
  const key=id.parse(req.params.id);
  const {employeeId}=z.object({employeeId:id}).strict().parse(req.body);
  await transaction(async client=>{
    const updated=await client.query(`UPDATE departments d SET head_id=$2 WHERE id=$1 AND EXISTS
      (SELECT FROM employees e WHERE e.id=$2 AND e.department_id=d.id AND e.status='active')`,[key,employeeId]);
    if(!updated.rowCount)throw new HttpError(422,'Department head must be an active member');
    await audit(res.locals.requestId,res.locals.actor.id,'department_head_changed','department',key,client);
  });
  res.status(204).end();
});

