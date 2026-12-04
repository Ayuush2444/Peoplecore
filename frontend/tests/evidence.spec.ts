import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect,test } from '@playwright/test';

const secret=/^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(resolve('../.env'),'utf8'))?.[1].trim();
const folder=resolve('../evidence/assessments/assessment-01/screenshots');

test('HR opens a persisted profile, reporting structure and synthetic performance record',async({page})=>{
  if(!secret)throw new Error('Missing demo password');
  await mkdir(folder,{recursive:true});
  await page.goto('/');
  await page.getByLabel('Email address').fill('hr@peoplecore.test');
  await page.getByLabel('Password').fill(secret);
  await page.getByRole('button',{name:'Sign in'}).click();
  await page.getByRole('button',{name:'Employees',exact:true}).click();
  await page.getByLabel('Search employees').fill('Riley');
  await page.getByRole('button',{name:'Riley Morgan',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Employment history'})).toBeVisible();
  await page.screenshot({path:resolve(folder,'07-employee-profile.png'),fullPage:true});
  await page.getByRole('button',{name:'Close profile'}).click();
  await page.getByRole('button',{name:'View reporting structure'}).click();
  await expect(page.locator('.organization').getByText('Avery Chen')).toBeVisible();
  await page.screenshot({path:resolve(folder,'08-reporting-structure.png'),fullPage:true});
  await page.getByRole('button',{name:'Performance',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Riley Morgan · Synthetic midyear review'})).toBeVisible();
  await page.screenshot({path:resolve(folder,'09-performance-review.png'),fullPage:true});
});


test('Swagger UI loads the local Express specification',async({page})=>{
  const api=process.env.PEOPLECORE_TEST_API??'http://127.0.0.1:4317';
  const directory=resolve('../evidence/assessments/assessment-13/screenshots');
  await mkdir(directory,{recursive:true});
  await page.goto(api+'/docs/');
  await expect(page.locator('.swagger-ui .info .title')).toContainText('PeopleCore Express API');
  await expect(page.locator('.swagger-ui').getByText('/api/v1/auth/login',{exact:true})).toBeVisible();
  await page.screenshot({path:resolve(directory,'swagger-express.png')});
});

test('records real lifecycle cases, document upload and administrator audit',async({page,request})=>{
  if(!secret)throw new Error('Missing demo password');
  const endpoint=process.env.PEOPLECORE_TEST_API??'http://127.0.0.1:4317';
  const credentials=async(role:string)=>{
    const reply=await request.post(endpoint+'/api/v1/auth/login',{data:{email:role+'@peoplecore.test',password:secret}});
    expect(reply.status()).toBe(200);
    return {Authorization:'Bearer '+(await reply.json()).data.accessToken};
  };
  const route=(path:string)=>endpoint+'/api/v1'+path;
  const hr=await credentials('hr');
  const employee=await credentials('employee');
  const [directory,departments,designations]=await Promise.all([
    request.get(route('/employees?search=PC-EVIDENCE'),{headers:hr}),
    request.get(route('/departments'),{headers:hr}),
    request.get(route('/designations'),{headers:hr}),
  ]);
  let hire=(await directory.json()).data[0];
  if(!hire){
    const result=await request.post(route('/employees'),{headers:hr,data:{
      code:'PC-EVIDENCE',name:'Fictional Onboarding',email:'onboarding-evidence@peoplecore.test',
      departmentId:(await departments.json()).data[0].id,designationId:(await designations.json()).data[0].id,
      managerId:null,joinedOn:'2026-01-05',
    }});
    expect(result.status()).toBe(201);
    hire=(await result.json()).data;
  }
  const existing=await request.get(route('/lifecycle'),{headers:hr});
  if(!(await existing.json()).data.some((x:{employee_id:number;kind:string})=>x.employee_id===hire.id&&x.kind==='onboarding')){
    const created=await request.post(route('/lifecycle'),{headers:hr,data:{
      employeeId:hire.id,kind:'onboarding',effectiveDay:'2026-01-05',
    }});
    expect(created.status()).toBe(201);
  }
  const existingExit=await request.get(route('/lifecycle'),{headers:employee});
  if(!(await existingExit.json()).data.some((x:{kind:string})=>x.kind==='offboarding')){
    const exit=await request.post(route('/lifecycle'),{headers:employee,data:{kind:'offboarding',effectiveDay:'2036-12-31'}});
    expect(exit.status()).toBe(201);
  }
  await mkdir(folder,{recursive:true});
  const signIn=async(role:string)=>{
    await page.goto('/');
    await page.getByLabel('Email address').fill(role+'@peoplecore.test');
    await page.getByLabel('Password').fill(secret);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
  };
  await signIn('hr');
  await page.getByRole('button',{name:'Lifecycle',exact:true}).click();
  const onboarding=page.locator('section').filter({has:page.getByRole('heading',{name:'Fictional Onboarding · onboarding'})});
  const offboarding=page.locator('section').filter({has:page.getByRole('heading',{name:'Riley Morgan · offboarding'})});
  await expect(onboarding).toBeVisible();
  await expect(offboarding).toBeVisible();
  await onboarding.screenshot({path:resolve(folder,'10-onboarding-checklist.png')});
  await offboarding.screenshot({path:resolve(folder,'11-offboarding-checklist.png')});
  await page.getByRole('button',{name:'Documents',exact:true}).click();
  const sample='assessment-evidence.png';
  await expect(page.getByText('Loading records…')).toHaveCount(0);
  if(!(await page.getByRole('cell',{name:sample,exact:true}).count())){
    await page.getByLabel('File').setInputFiles({
      name:sample,mimeType:'image/png',
      buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l4kAAAAASUVORK5CYII=','base64'),
    });
    await page.getByRole('button',{name:'Upload',exact:true}).click();
    await expect(page.getByText('Document uploaded.')).toBeVisible();
  }
  await expect(page.getByRole('cell',{name:sample,exact:true})).toBeVisible();
  await page.screenshot({path:resolve(folder,'12-document-upload.png'),fullPage:true});
  await signIn('admin');
  await page.getByRole('button',{name:'Audit',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Recent audit events'})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'Request ID'})).toBeVisible();
  await page.screenshot({path:resolve(folder,'13-administrator-audit.png')});

  await page.goto('/');
  await page.getByLabel('Email address').fill('employee@peoplecore.test');
  await page.getByLabel('Password').fill('intentionally-invalid-local-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'Invalid credentials'})).toHaveText('Invalid credentials');
  await page.screenshot({path:resolve(folder,'14-invalid-login.png'),fullPage:true});
  const accessEvidence=resolve('../evidence/assessments/assessment-04/screenshots');
  await mkdir(accessEvidence,{recursive:true});
  await page.setExtraHTTPHeaders(employee);
  const denied=await page.goto(route('/payroll/runs'));
  expect(denied?.status()).toBe(403);
  await expect(page.locator('body')).toContainText('Access denied');
  await page.screenshot({path:resolve(accessEvidence,'employee-payroll-access-denied.png')});
  await page.setExtraHTTPHeaders({});
});
