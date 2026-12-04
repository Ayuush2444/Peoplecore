import { Router } from 'express';
import { z } from 'zod';
import { type Actor,allow } from './auth.js';
import { pool,transaction } from './db.js';
import { HttpError,audit } from './http.js';

export const records=Router();
const id=z.coerce.number().int().min(1).max(2147483647);
const text=z.string().trim().min(2).max(3000);
const scope="($1 IN ('hr','admin') OR e.id=$2)";
const reviewScope="($1 IN ('hr','admin') OR e.id=$2 OR ($1='manager' AND e.manager_id=$2))";

records.get('/documents',async(_req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows}=await pool.query(`SELECT d.id,d.employee_id,d.name,d.category,d.media_type,d.created_at,e.name AS employee
    FROM employee_documents d JOIN employees e ON e.id=d.employee_id WHERE ${scope} ORDER BY d.id DESC LIMIT 100`,
  [actor.role,actor.employee_id]);
  res.json({data:rows});
});

records.post('/documents',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({employeeId:id.optional(),name:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,115}$/),
    category:z.enum(['identity','employment','other']),data:z.string().min(4).max(1398104)
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)}).strict().parse(req.body);
  const owner=p.employeeId??actor.employee_id;
  if(owner!==actor.employee_id&&!['hr','admin'].includes(actor.role)) throw new HttpError(403,'Access denied');
  const content=Buffer.from(p.data,'base64');
  if(content.length>1048576) throw new HttpError(413,'Document exceeds one MiB');
  const ext=p.name.toLowerCase().split('.').at(-1);
  const type=ext==='pdf'&&content.subarray(0,5).toString()==='%PDF-'?'application/pdf'
    : ext==='png'&&content.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png'
    : (ext==='jpg'||ext==='jpeg')&&content.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':null;
  if(!type) throw new HttpError(422,'Document content and extension must match PDF, PNG or JPEG');
  const row=await transaction(async client=>{
    const {rows:[record]}=await client.query(`INSERT INTO employee_documents(employee_id,author_id,name,category,media_type,content)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,name,category,media_type`,[owner,actor.id,p.name,p.category,type,content]);
    await audit(res.locals.requestId,actor.id,'document_uploaded','document',record.id,client);
    return record;
  });
  res.status(201).json({data:row});
});

records.get('/documents/:id/file',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows:[record]}=await pool.query(`SELECT d.* FROM employee_documents d JOIN employees e ON e.id=d.employee_id
    WHERE ${scope} AND d.id=$3`,[actor.role,actor.employee_id,id.parse(req.params.id)]);
  if(!record) throw new HttpError(404,'Document unavailable');
  await audit(res.locals.requestId,actor.id,'document_downloaded','document',record.id);
  res.attachment(record.name).type('application/octet-stream').send(record.content);
});

records.get('/review-cycles',async(_req,res)=>{
  const {rows}=await pool.query('SELECT id,name,starts::text,ends::text FROM review_cycles ORDER BY starts DESC LIMIT 100');
  res.json({data:rows});
});

records.post('/review-cycles',allow('hr','admin'),async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({name:z.string().trim().min(2).max(100),starts:z.iso.date(),ends:z.iso.date()}).strict().parse(req.body);
  const row=await transaction(async client=>{
    const {rows:[record]}=await client.query('INSERT INTO review_cycles(name,starts,ends) VALUES ($1,$2,$3) RETURNING id,name',[p.name,p.starts,p.ends]);
    await audit(res.locals.requestId,actor.id,'review_cycle_created','review_cycle',record.id,client);
    return record;
  });
  res.status(201).json({data:row});
});

records.get('/reviews',async(_req,res)=>{
  const actor:Actor=res.locals.actor;
  const {rows}=await pool.query(`SELECT r.*,e.name,e.manager_id,c.name AS cycle FROM reviews r
    JOIN employees e ON e.id=r.employee_id JOIN review_cycles c ON c.id=r.cycle_id
    WHERE ${reviewScope} ORDER BY r.id DESC LIMIT 100`,[actor.role,actor.employee_id]);
  res.json({data:rows});
});

records.post('/reviews',allow('hr','admin','manager'),async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const p=z.object({cycleId:id,employeeId:id,goal:text}).strict().parse(req.body);
  const row=await transaction(async client=>{
    const {rows:[record]}=await client.query(`INSERT INTO reviews(cycle_id,employee_id,goal)
      SELECT c.id,e.id,$4 FROM employees e CROSS JOIN review_cycles c
      WHERE c.id=$3 AND e.id=$5 AND ($1 IN ('hr','admin') OR e.manager_id=$2) RETURNING id,state`,
    [actor.role,actor.employee_id,p.cycleId,p.goal,p.employeeId]);
    if(!record) throw new HttpError(404,'Employee or review cycle unavailable');
    await audit(res.locals.requestId,actor.id,'review_goal_created','review',record.id,client);
    return record;
  });
  res.status(201).json({data:row});
});

records.post('/reviews/:id/action',async(req,res)=>{
  const actor:Actor=res.locals.actor;
  const reviewId=id.parse(req.params.id);
  const p=z.discriminatedUnion('action',[
    z.object({action:z.literal('assess'),content:text}).strict(),
    z.object({action:z.literal('feedback'),content:text,rating:z.number().int().min(1).max(5)}).strict(),
    z.object({action:z.literal('approve')}).strict(),
  ]).parse(req.body);
  const state=await transaction(async client=>{
    const {rows:[review]}=await client.query(`SELECT r.state,r.employee_id,e.manager_id FROM reviews r
      JOIN employees e ON e.id=r.employee_id WHERE r.id=$1 FOR UPDATE OF r`,[reviewId]);
    if(!review) throw new HttpError(404,'Review unavailable');
    if(p.action==='assess'&&(actor.employee_id!==review.employee_id||review.state!=='self_assessment')
      ||p.action==='feedback'&&(actor.role!=='manager'||actor.employee_id!==review.manager_id||review.state!=='manager_review')
      ||p.action==='approve'&&(!['hr','admin'].includes(actor.role)||actor.employee_id===review.employee_id||review.state!=='hr_review'))
      throw new HttpError(403,'Review action unavailable');
    const next=p.action==='assess'?'manager_review':p.action==='feedback'?'hr_review':'complete';
    await client.query(`UPDATE reviews SET state=$2,self_assessment=coalesce($3,self_assessment),
      feedback=coalesce($4,feedback),rating=coalesce($5,rating) WHERE id=$1`,
    [reviewId,next,p.action==='assess'?p.content:null,p.action==='feedback'?p.content:null,p.action==='feedback'?p.rating:null]);
    await audit(res.locals.requestId,actor.id,`review_${next}`,'review',reviewId,client);
    return next;
  });
  res.json({data:{id:reviewId,state}});
});

