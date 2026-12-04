import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect,test,type Page } from '@playwright/test';

const secret=/^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(resolve('../.env'),'utf8'))?.[1].trim();
const open=(page:Page,name:string)=>page.getByRole('button',{name,exact:true}).click();

async function login(page:Page,role:string) {
  if(!secret)throw new Error('Missing local credentials');
  await page.goto('/');
  await page.getByLabel('Email address').fill(role+'@peoplecore.test');
  await page.getByLabel('Password').fill(secret);
  await open(page,'Sign in');
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
}

async function photo(page:Page,assessment:string,name:string) {
  const folder=resolve('../evidence/assessments/assessment-'+assessment+'/screenshots');
  await mkdir(folder,{recursive:true});
  await page.screenshot({path:resolve(folder,name+'.png'),fullPage:true});
}

test.describe.configure({mode:'serial'});
test.use({video:'on'});
test.afterEach(async({page},info)=>{
  if(info.status!=='passed')return;
  const recording=page.video();
  if(!recording)return;
  await page.close();
  const directory=resolve('../evidence/recordings');
  await mkdir(directory,{recursive:true});
  const filename=info.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'')+'.webm';
  await recording.saveAs(resolve(directory,filename));
});

test('prepare, approve and execute a synthetic payroll; employee downloads PDF',async({page})=>{
  const period='2025-03-01 to 2025-03-31';
  const row=page.getByRole('row').filter({hasText:period});
  await login(page,'payroll');
  await open(page,'Payroll');
  await expect(page.getByText('Loading records…')).toHaveCount(0);
  if(await row.count()===0) {
    await page.getByLabel('Period start').fill('2025-03-01');
    await page.getByLabel('Period end').fill('2025-03-31');
    await open(page,'Prepare payroll');
    await expect(page.getByText('Payroll prepared.')).toBeVisible();
  }
  if(await row.getByRole('button',{name:'Approve'}).count()) {
    await page.getByRole('button',{name:'Sign out'}).click();
    await login(page,'admin');await open(page,'Payroll');
    await row.getByRole('button',{name:'Approve'}).click();
    await expect(page.getByText('Payroll updated.')).toBeVisible();
  }
  if(await row.getByRole('button',{name:'Execute'}).count()) {
    await row.getByRole('button',{name:'Execute'}).click();
    await expect(row.getByText('Locked')).toBeVisible();
  }
  await expect(row.getByText('Locked')).toBeVisible();
  await photo(page,'05','executed-payroll-ledger');
  const payrollFolder=resolve('../evidence/assessments/assessment-05/screenshots');
  await page.locator('section').filter({has:page.getByRole('heading',{name:'Prepare a pay period'})})
    .screenshot({path:resolve(payrollFolder,'payroll-preparation.png')});
  await page.locator('section').filter({has:page.getByRole('heading',{name:'Salary revision'})})
    .screenshot({path:resolve(payrollFolder,'salary-components.png')});
  await page.getByRole('button',{name:'Sign out'}).click();
  await login(page,'employee');await open(page,'Payroll');
  const slip=page.getByRole('row').filter({hasText:period});
  await expect(slip).toHaveCount(1);
  await expect(slip.getByText('Riley Morgan')).toBeVisible();
  await expect(page.getByText('Jordan Ellis')).toHaveCount(0);
  const accepted=page.waitForEvent('download');
  await slip.getByRole('button',{name:'Download PDF'}).click();
  const file=await accepted;
  const directory=resolve('../evidence/assessments/assessment-05');
  await file.saveAs(resolve(directory,'synthetic-payslip.pdf'));
  await photo(page,'01','06-employee-payslip');
});

test('submits employee leave and verifies manager and HR approval screens',async({page})=>{
  await login(page,'employee');await open(page,'Leave');
  await page.getByLabel('Leave type').selectOption({label:'Unpaid leave'});
  await page.getByLabel('Start date').fill('2036-05-05');
  await page.getByLabel('End date').fill('2036-05-05');
  await page.getByLabel('Reason').fill('Synthetic approval demonstration');
  await open(page,'Submit request');
  await expect(page.getByText('Leave request submitted.')).toBeVisible();
  const row=page.getByRole('row').filter({hasText:'2036-05-05 to 2036-05-05'}).first();
  await page.getByRole('button',{name:'Sign out'}).click();
  await login(page,'manager');await open(page,'Leave');
  await expect(row.getByRole('button',{name:'approve',exact:true})).toBeVisible();
  await photo(page,'07','manager-pending-leave');
  await row.getByRole('button',{name:'approve',exact:true}).click();
  await expect(row.getByText('hr pending')).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await login(page,'hr');await open(page,'Leave');
  await row.getByRole('button',{name:'approve',exact:true}).click();
  await expect(row.getByText('approved',{exact:true})).toBeVisible();
  await photo(page,'07','hr-approved-leave');
  await page.getByRole('button',{name:'Sign out'}).click();
  await login(page,'employee');await open(page,'Leave');
  await row.getByRole('button',{name:'cancel',exact:true}).click();
  await expect(row.getByText('cancelled')).toBeVisible();
});

test('HR can see workforce metrics and monthly chart',async({page})=>{
  await login(page,'hr');await open(page,'Analytics');
  await expect(page.getByRole('heading',{name:'Workforce summary'})).toBeVisible();
  await expect(page.getByRole('img',{name:'Bar chart of monthly hires and exits'})).toBeVisible();
  await photo(page,'06','workforce-analytics');
});


test('employee requests a time correction and manager approves it',async({page})=>{
  await login(page,'employee');await open(page,'Attendance');
  const clockIn=page.getByRole('button',{name:'Clock in',exact:true});
  const clockOut=page.getByRole('button',{name:'Clock out',exact:true});
  await expect(clockIn.or(clockOut)).toBeEnabled();
  if(await clockOut.isVisible())await clockOut.click();
  await clockIn.click();
  await expect(page.getByText('Clock-in recorded.')).toBeVisible();
  await clockOut.click();
  await expect(page.getByText('Clock-out recorded.')).toBeVisible();
  const reason='Synthetic correction '+Date.now();
  await page.getByLabel('Corrected clock-in').fill('2025-05-06T09:00');
  await page.getByLabel('Corrected clock-out').fill('2025-05-06T17:30');
  await page.getByLabel('Reason').fill(reason);
  await open(page,'Request correction');
  await expect(page.getByText('Correction requested.')).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await login(page,'manager');await open(page,'Attendance');
  const correction=page.getByRole('row').filter({hasText:reason});
  await expect(correction.getByText('pending',{exact:true})).toBeVisible();
  await correction.getByRole('button',{name:'Approve',exact:true}).click();
  await expect(correction.getByText('approved',{exact:true})).toBeVisible();
  await photo(page,'07','approved-attendance-correction');
});
