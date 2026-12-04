# Assessment 15 · Incident simulation

- [Calculator outage and concurrent replay](../../../docs/incidents/calculator-outage.md) used an offline real calculator endpoint, preserved the approved run, and verified one execution across two retries.
- [Leave concurrency deadlock](../../../docs/incidents/leave-concurrency.md) includes the initial PostgreSQL 40P01 and the post-fix concurrency regression.
- [Notification failure and recovery](../../../docs/incidents/notification-recovery.md) verifies four exhausted attempts and an authorized replay producing one preview per mock channel. [Timeline and results](job-recovery.txt)
- [Attendance correction](../assessment-07/screenshots/approved-attendance-correction.png) records an employee's corrected punch and the manager's approval. The backend test verifies the changed timestamp and denies repeated decisions. [Regression suite](../../test-reports/backend-tests.txt)
- [Salary visibility](../assessment-04/api/employee-payroll-denied.json) records the employee's HTTP 403 on payroll runs. The authorized employee payslip flow returns just that employee's slip.

Additional incident evidence can be reproduced through the listed regression suites. Independent forensic timelines for incorrect arithmetic and unauthorized attempted access remain limited to calculation fixtures, request IDs, and audit or error captures.


The repeated-browser run also identified a shared authentication quota that counted successful traffic and blocked valid sign-in and sign-out. The corrected limiter counts failed credential submissions and refreshes. The regression rotates one session 63 times and verifies logout still succeeds. [Before-fix browser output](before-fix-authentication-quota.txt)
