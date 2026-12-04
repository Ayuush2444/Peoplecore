import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve('../.tools/playwright');
process.env.NEXT_TELEMETRY_DISABLED = '1';
export default defineConfig({
  testDir: './tests',
  testIgnore: '**/unit/**',
  outputDir: '../evidence/test-reports/playwright-output',
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.PEOPLECORE_BROWSER_URL ?? 'http://127.0.0.1:4318', viewport: { width: 1440, height: 980 } },
  webServer: process.env.PEOPLECORE_BROWSER_URL ? undefined : [
    { command: '.venv\\Scripts\\python.exe -m uvicorn services.payroll.main:app --host 127.0.0.1 --port 8317', cwd: '..', url: 'http://127.0.0.1:8317/health', reuseExistingServer: true },
    { command: '.venv\\Scripts\\python.exe -m uvicorn services.analytics.main:app --host 127.0.0.1 --port 8318', cwd: '..', url: 'http://127.0.0.1:8318/health', reuseExistingServer: true },
    { command: 'npm --prefix ../backend start', url: 'http://127.0.0.1:4317/ready', reuseExistingServer: true },
    { command: 'npm run dev', url: 'http://127.0.0.1:4318', reuseExistingServer: true, timeout: 90000 },
  ],
});
