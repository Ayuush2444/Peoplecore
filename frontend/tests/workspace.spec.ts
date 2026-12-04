import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const credential = /^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(resolve('../.env'),'utf8'))?.[1].trim();
const evidence = resolve('../evidence/assessments/assessment-01/screenshots');

async function signIn(page:Page, role:string) {
  if (!credential) throw new Error('Missing local demo password');
  await page.goto('/');
  await page.getByLabel('Email address').fill(role+'@peoplecore.test');
  await page.getByLabel('Password').fill(credential);
  await page.getByRole('button',{name:'Sign in'}).click();
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
  await expect(page.getByText('Loading workspace data…')).toHaveCount(0);
}

test.beforeAll(()=>mkdir(evidence,{recursive:true}));
test('HR overview, directory search and shift templates',async({page})=>{
  await signIn(page,'hr');
  await expect(page.getByText('Jordan Ellis')).toBeVisible();
  await page.screenshot({path:resolve(evidence,'01-hr-overview.png'),fullPage:true});
  await page.getByRole('button',{name:'Employees',exact:true}).click();
  await expect(page.getByRole('button',{name:'Avery Chen',exact:true})).toBeVisible();
  await page.screenshot({path:resolve(evidence,'02-employee-directory.png'),fullPage:true});
  await page.getByLabel('Search employees').fill('Riley');
  await expect(page.getByText('1 records')).toBeVisible();
  await expect(page.getByText('Taylor Francis')).toHaveCount(0);
  await page.getByRole('button',{name:'Shifts',exact:true}).click();
  await expect(page.getByRole('cell',{name:'Operations night',exact:true})).toBeVisible();
  await page.screenshot({path:resolve(evidence,'03-shift-templates.png'),fullPage:true});
});

test('employee records attendance and sees own mobile workspace',async({page})=>{
  await page.setViewportSize({width:420,height:900});
  await signIn(page,'employee');
  await page.getByRole('button',{name:'Attendance',exact:true}).click();
  const end = page.getByRole('button',{name:'Clock out'});
  const start = page.getByRole('button',{name:'Clock in'});
  await expect(start.or(end)).toBeEnabled();
  if (await end.isVisible()) {
    await end.click();
    await expect(page.getByText('Clock-out recorded.')).toBeVisible();
  }
  await start.click();
  await expect(page.getByText('Clock-in recorded.')).toBeVisible();
  await page.screenshot({path:resolve(evidence,'04-mobile-attendance.png'),fullPage:true});
  await end.click();
  await expect(page.getByText('Clock-out recorded.')).toBeVisible();
});

test('all secondary roles load their own scoped overview', async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Sign in'})).toBeVisible();
  await page.screenshot({path:resolve(evidence,'00-login.png'),fullPage:true});
  const labels={manager:'Manager',payroll:'Payroll Specialist',admin:'Administrator',employee:'Employee'} as const;
  for (const role of Object.keys(labels) as (keyof typeof labels)[]) {
    await signIn(page,role);
    await expect(page.locator('.role')).toHaveText(labels[role]);
    await page.screenshot({path:resolve(evidence,`05-${role}-overview.png`),fullPage:true});
    await page.getByRole('button',{name:'Sign out'}).click();
    await expect(page.getByRole('heading',{name:'Sign in'})).toBeVisible();
  }
});
