# PeopleCore PostgreSQL model

```mermaid
erDiagram
    DEPARTMENTS ||--o{ EMPLOYEES : contains
    DEPARTMENTS ||--o{ TEAMS : groups
    TEAMS o|--o{ EMPLOYEES : assigns
    DESIGNATIONS ||--o{ EMPLOYEES : classifies
    EMPLOYEES o|--o{ EMPLOYEES : manages
    EMPLOYEES ||--o| ACCOUNTS : authenticates
    ACCOUNTS ||--o{ SESSIONS : owns
    ACCOUNTS ||--o{ AUDIT_EVENTS : records
    AUDIT_EVENTS ||--o| INTEGRATION_OUTBOX : enqueues
    INTEGRATION_OUTBOX ||--o{ INTEGRATION_PREVIEWS : produces
    EMPLOYEES ||--o{ EMPLOYEE_HISTORY : changes
    EMPLOYEES ||--o{ LIFECYCLE_CASES : opens
    LIFECYCLE_CASES ||--o{ LIFECYCLE_TASKS : contains
    EMPLOYEES ||--o{ EMPLOYEE_DOCUMENTS : owns
    EMPLOYEES ||--o{ REVIEWS : receives
    REVIEW_CYCLES ||--o{ REVIEWS : includes
    EMPLOYEES ||--o{ SHIFT_ASSIGNMENTS : works
    SHIFTS ||--o{ SHIFT_ASSIGNMENTS : schedules
    SHIFT_ASSIGNMENTS o|--o| ATTENDANCE : records
    ATTENDANCE ||--o{ ATTENDANCE_CORRECTIONS : corrects
    EMPLOYEES ||--o{ LEAVE_REQUESTS : requests
    EMPLOYEES ||--o{ LEAVE_BALANCES : holds
    LEAVE_TYPES ||--o{ LEAVE_REQUESTS : classifies
    LEAVE_TYPES ||--o{ LEAVE_BALANCES : measures
    EMPLOYEES ||--o{ SALARY_REVISIONS : applies
    PAYROLL_RUNS ||--o{ PAYROLL_ITEMS : snapshots
    EMPLOYEES ||--o{ PAYROLL_ITEMS : earns
    PAYROLL_ITEMS ||--o{ PAYROLL_ADJUSTMENTS : corrects
```

Migrations use a transaction-level lock and record file checksums. Refresh rotation updates the prior token hash conditionally. Directory page rows and total share one PostgreSQL snapshot. Leave and shift overlap rules use GiST exclusions. A partial unique index limits employees to one open punch. Approval serializes updates to the request and updates leave balances in the transaction. Payroll serializes correction approval and preparation, then locks executed runs through a conditional state update. Role and salary restrictions are enforced in Express and the runtime database role cannot edit audit history.

The [live schema evidence](../../evidence/assessments/assessment-03/live-schema-and-integrity.txt) contains migration rows, indices, constraints, employee counts and current ledger row counts.

