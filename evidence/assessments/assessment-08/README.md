# Assessment 08 · HR integrations

Audited workforce events produce durable outbox rows. A Redis-backed worker writes sandbox email/calendar previews, and the API provides a mock payroll export.

[Mock previews](api/) · [Reconciled mock payroll CSV](mock-payroll.csv) · [Worker recovery](../assessment-15/job-recovery.txt) · [Document authorization tests](../../test-reports/backend-tests.txt)

## Open acceptance items

External integrations are deliberately sandboxed. The mock worker recovery drill demonstrates exhausted retries and a successful administrative retry.

