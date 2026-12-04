# Payroll capstone evidence

The executed ledger contains a unique nonoverlapping period, one stored payroll input per employee, an independent approval actor, and one execution result per employee. The stateless FastAPI calculator processes persisted input snapshots. A conditional transition and the result writes share one PostgreSQL transaction.

- [Database reconciliation](../assessments/assessment-03/live-schema-and-integrity.txt)
- [Executed ledger screenshot](../assessments/assessment-05/screenshots/executed-payroll-ledger.png)
- [Calculator benchmark and JSON sample](../test-reports/payroll-benchmark.json)
- [Calculator outage, retry and correction regression](../test-reports/backend-tests.txt)
- [Executed payroll API and employee payslip response](../assessments/assessment-05/api/)
- [Reconciled mock export](../assessments/assessment-08/mock-payroll.csv)
- [Synthetic employee payslip](../assessments/assessment-05/synthetic-payslip.pdf)

The regression proves that calculator failure leaves the run approved with zero results, one concurrent retry commits and another replays, and a correction from a locked period is snapshotted once into a later pay period after a separate approval.

