import { Router } from 'express';
import { z } from 'zod';
import { allow,type Actor } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const employeeChanges=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
employeeChanges.get('/:id/history',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows}=await pool.query(`SELECT h.id,h.changed_at,h.before_state,h.after_state FROM employee_history h
    JOIN employees e ON e.id=h.employee_id WHERE h.employee_id=$3
    AND ($1 IN ('admin','hr') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2)) ORDER BY h.id DESC LIMIT 100`,
  [actor.role,actor.employee_id,id.parse(req.params.id)]);
  res.json({data:rows});
});
employeeChanges.patch('/:id',allow('hr','admin'),async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const employeeId=id.parse(req.params.id);
  const p=z.object({name:z.string().trim().min(1).max(160),departmentId:id,designationId:id,
    managerId:id.nullable(),teamId:id.nullable()}).strict().parse(req.body);
  const result=await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(721372)');
    if(p.managerId!==null){
      const {rowCount}=await client.query(`WITH RECURSIVE ancestors AS (
        SELECT id,manager_id FROM employees WHERE id=$1 UNION
        SELECT e.id,e.manager_id FROM employees e JOIN ancestors a ON e.id=a.manager_id)
        SELECT 1 FROM ancestors WHERE id=$2`,[p.managerId,employeeId]);
      if(rowCount)throw new HttpError(409,'Reporting relationship would create a cycle');
    }
    const {rows:[record]}=await client.query(`UPDATE employees SET name=$2,department_id=$3,designation_id=$4,
      manager_id=$5,team_id=$6 WHERE id=$1 RETURNING id,name,department_id,designation_id,manager_id,team_id,status`,
    [employeeId,p.name,p.departmentId,p.designationId,p.managerId,p.teamId]);
    if(!record)throw new HttpError(404,'Employee unavailable');
    await audit(res.locals.requestId,actor.id,'employee_updated','employee',employeeId,client);
    return record;
  });
  res.json({data:result});
});

