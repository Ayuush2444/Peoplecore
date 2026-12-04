import { mkdir, writeFile } from 'node:fs/promises';

const routes = [
  ['get','/health','Service health',false],['get','/ready','Database readiness',false],
  ['post','/auth/login','Create session',false,{email:'employee@peoplecore.test',password:'{{demoPassword}}'}],
  ['post','/auth/refresh','Rotate refresh token',false,{refreshToken:'{{refreshToken}}'}],
  ['get','/auth/me','Current account'],['post','/auth/logout','Revoke current session'],
  ['post','/auth/reset/issue','Issue development password reset',true,{email:'employee@peoplecore.test'}],
  ['post','/auth/reset/complete','Redeem development password reset',false,{code:'{{resetCode}}',password:'{{newPassword}}'}],
  ['get','/accounts','Administrator account listing'],['post','/accounts','Provision a synthetic account',true,{employeeId:1,role:'employee'}],
  ['post','/accounts/{id}/role','Change an account role',true,{role:'manager'}],
  ['get','/employees','Scoped employee directory'],['get','/employees/{id}','Employee profile'],
  ['post','/employees','Create employee',true,{code:'DEMO-NEW',name:'Casey Demo',email:'casey@peoplecore.test',departmentId:1,designationId:1,managerId:null,joinedOn:'2026-01-05'}],
  ['patch','/employees/{id}','Change employee organization fields',true,{name:'Casey Demo',departmentId:1,designationId:1,managerId:null,teamId:null}],
  ['get','/employees/{id}/history','Employment history'],['get','/departments','Departments'],
  ['get','/designations','Designations'],['get','/organization','Reporting relationships'],
  ['post','/organization/departments','Create department',true,{name:'Synthetic department'}],
  ['post','/organization/designations','Create designation',true,{name:'Synthetic designation'}],
  ['post','/organization/teams','Create team',true,{name:'Synthetic team',departmentId:1}],
  ['post','/organization/departments/{id}/head','Assign department head',true,{employeeId:1}],
  ['get','/metrics','Administrator runtime metrics'],
  ['get','/audit','Administrator audit trail'],['get','/lifecycle','Lifecycle cases'],
  ['post','/lifecycle','Start a lifecycle case',true,{kind:'offboarding',effectiveDay:'2026-01-30'}],
  ['post','/lifecycle/{id}/action','Advance case or complete task',true,{action:'advance'}],
  ['get','/workforce/leave','Scoped leave requests'],['get','/workforce/leave/options','Leave types and own balances'],
  ['post','/workforce/leave','Request leave',true,{typeId:1,start:'2026-01-12',end:'2026-01-12',reason:'Synthetic demonstration'}],
  ['post','/workforce/leave/{id}/decision','Approve, reject or cancel leave',true,{decision:'approve'}],
  ['get','/workforce/shifts','Shift templates'],['post','/workforce/shifts','Create shift',true,{name:'Example night',timezone:'Asia/Kolkata',begins:'22:00',ends:'06:00'}],
  ['get','/workforce/shift-assignments','Scoped shift schedule'],['post','/workforce/shift-assignments','Assign shift',true,{employeeId:1,shiftId:2,date:'2026-01-12'}],
  ['get','/workforce/shift-assignments/history','Scoped history of shift changes'],
  ['post','/workforce/shift-assignments/{id}/change','Change a future shift',true,{shiftId:2}],
  ['get','/attendance-summary','Attendance and missing punches summary'],
  ['get','/workforce/attendance','Scoped attendance'],['post','/workforce/attendance/clock-in','Record clock-in'],
  ['post','/workforce/attendance/clock-out','Record clock-out'],
  ['get','/attendance-corrections','Scoped corrections'],['post','/attendance-corrections','Request correction',true,{attendanceId:1,clockIn:'2026-01-12T09:00:00+05:30',clockOut:'2026-01-12T18:00:00+05:30',reason:'Missing punch'}],
  ['post','/attendance-corrections/{id}/decision','Approve or reject correction',true,{decision:'approved'}],
  ['get','/payroll/adjustments','Payroll corrections'],['post','/payroll/adjustments','Enter an adjustment for a later period',true,{runId:1,employeeId:1,effectiveOn:'2026-12-15',kind:'earning',amount:'25.00',reason:'Synthetic adjustment'}],
  ['post','/payroll/adjustments/{id}/approve','Approve a payroll correction'],
  ['get','/payroll/runs','Payroll ledger'],['post','/payroll/runs','Prepare pay period',true,{start:'2025-04-01',end:'2025-04-30'}],
  ['post','/payroll/runs/{id}/approve','Approve as a separate actor'],['post','/payroll/runs/{id}/execute','Execute or replay'],
  ['post','/payroll/salary-revisions','Create effective-dated revision',true,{employeeId:1,effectiveOn:'2026-01-01',components:{basic:'4200.00',tax_rate:'0.10'}}],
  ['get','/payroll/payslips','Authorized payslips'],['get','/payroll/payslips/{runId}/{employeeId}/pdf','Download payslip PDF'],
  ['get','/records/documents','Authorized document metadata'],
  ['post','/records/documents','Upload authorized document',true,{name:'example.pdf',category:'employment',data:'{{base64File}}'}],
  ['get','/records/documents/{id}/file','Download authorized document'],
  ['get','/records/review-cycles','Review cycles'],['post','/records/review-cycles','Create review cycle',true,{name:'Synthetic cycle',starts:'2026-01-01',ends:'2026-12-31'}],
  ['get','/records/reviews','Scoped performance reviews'],['post','/records/reviews','Assign a performance goal',true,{cycleId:1,employeeId:1,goal:'Complete demo training'}],
  ['post','/records/reviews/{id}/action','Submit assessment, feedback or approval',true,{action:'assess',content:'Synthetic demonstration'}],
  ['get','/analytics/workforce','Date-filtered workforce metrics'],
  ['get','/integrations/outbox','Mock notifications and delivery status'],['post','/integrations/outbox/{id}/retry','Retry failed preview'],
  ['get','/integrations/payroll/{id}/export','Download reconciled mock CSV'],
];

const noContent=new Set(['/payroll/adjustments/{id}/approve','/auth/logout','/auth/reset/complete','/organization/departments/{id}/head','/integrations/outbox/{id}/retry']);
const created=new Set(['/accounts','/payroll/adjustments','/auth/reset/issue','/employees','/organization/departments','/organization/designations','/organization/teams','/lifecycle','/workforce/leave','/workforce/shifts','/workforce/shift-assignments','/workforce/attendance/clock-in','/attendance-corrections','/payroll/runs','/payroll/salary-revisions','/records/documents','/records/review-cycles','/records/reviews']);
const query={
  '/employees':['search','departmentId','status','page','limit','sort'],
  '/analytics/workforce':['start','end','departmentId'],
  '/attendance-summary':['start','end'],
  '/workforce/shift-assignments':['start','end'],
};
const api={openapi:'3.1.0',info:{title:'PeopleCore Express API',version:'1.0.0'},servers:[{url:'/'}],
  components:{securitySchemes:{bearer:{type:'http',scheme:'bearer',bearerFormat:'JWT'}}},paths:{}};
const collection={info:{name:'PeopleCore Local API',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},
  variable:[{key:'baseUrl',value:'http://127.0.0.1:4317'},...['accessToken','refreshToken','demoPassword','resetCode','newPassword','base64File','id','runId','employeeId'].map(key=>({key,value:''}))],item:[]};
for(const [method,route,summary,auth=true,example] of routes){
  const path=['/health','/ready'].includes(route)?route:'/api/v1'+route;
  const code=method==='post'&&noContent.has(route)?204:method==='post'&&created.has(route)?201:200;
  const contentType=route.endsWith('/pdf')?'application/pdf':route.endsWith('/file')?'application/octet-stream':route.endsWith('/export')?'text/csv':'application/json';
  const uriParams=[...path.matchAll(/\{(\w+)\}/g)].map(([_match,name])=>({name,in:'path',required:true,schema:{type:'integer',minimum:1}}));
  const queryParams=(query[route]??[]).map(name=>({name,in:'query',required:['/analytics/workforce','/attendance-summary'].includes(route)&&name!=='departmentId',
    schema:['page','limit','departmentId'].includes(name)?{type:'integer',minimum:1}:['start','end'].includes(name)?{type:'string',format:'date'}:{type:'string'}}));
  api.paths[path]??={};
  api.paths[path][method]={summary,security:auth?[{bearer:[]}]:[],parameters:[...uriParams,...queryParams],
    ...(example&&{requestBody:{required:true,content:{'application/json':{schema:{type:'object'},example}}}}),
    responses:{[code]:{description:'Success',...(code!==204&&{content:{[contentType]:{schema:{type:contentType==='application/json'?'object':'string'}}}})},
      400:{description:'Invalid input'},...(auth&&{401:{description:'Sign in required'},403:{description:'Access denied'}}),
      404:{description:'Resource unavailable'},409:{description:'Conflict'},422:{description:'Business validation failed'},503:{description:'Dependency unavailable'}}};
  collection.item.push({name:summary,request:{method:method.toUpperCase(),
    auth:auth?{type:'bearer',bearer:[{key:'token',value:'{{accessToken}}'}]}:{type:'noauth'},
    ...(example&&{header:[{key:'Content-Type',value:'application/json'}],body:{mode:'raw',raw:JSON.stringify(example,null,2)}}),
    url:'{{baseUrl}}'+path.replace(/\{(\w+)\}/g,'{{$1}}')+(route==='/analytics/workforce'?'?start=2026-01-01&end=2026-12-31':'')}});
}
await mkdir(new URL('../docs/api/',import.meta.url),{recursive:true});
for(const [name,data] of [['openapi.json',api],['PeopleCore.postman_collection.json',collection]])
  await writeFile(new URL('../docs/api/'+name,import.meta.url),JSON.stringify(data,null,2)+'\n');

