# Concurrent leave submissions

The database's GiST exclusion constraint rejected overlapping active leave requests, but a test run exposed a timing window when two concurrent INSERT statements waited on each other inside the exclusion index. PostgreSQL detected a deadlock and returned SQLSTATE 40P01, surfaced as HTTP 500. The failed run is preserved in the assessment evidence.

The leave creation transaction now locks its employee row before the INSERT. Competing submissions for that employee serialize before the exclusion check. This gives one success and one normal conflict without removing the database constraint. Shift assignments use the same lock order so conflicting schedules for one employee also serialize.

The Supertest regression submits the same employee and date range concurrently, expects one 201 and one 409, and verifies that a later concurrent approval debits the balance once. Cancellation restores the balance. [Before](../../evidence/assessments/assessment-15/before-fix-leave-concurrency.txt) · [Regression output](../../evidence/test-reports/backend-tests.txt)

