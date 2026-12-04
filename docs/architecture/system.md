# PeopleCore system architecture

```mermaid
flowchart LR
    Browser --> Web[Next.js workspace]
    Web --> API[Express business API]
    API --> DB[(PostgreSQL)]
    API --> Calc[FastAPI Decimal payroll]
    API --> Analytics[FastAPI analytics]
    Worker[BullMQ worker] --> Redis[(Redis)]
    Worker --> DB
```

Express owns the write model and access checks. PostgreSQL is authoritative for directory, lifecycle, time, leave, payroll ledger, documents, reviews, sessions, audit, and the outbox. Payroll and analytics are stateless Python services. Payroll accepts Decimal-compatible inputs and returns line items as decimal strings. Analytics consumes a scoped aggregate snapshot. Redis distributes jobs. Durable outbox rows and unique preview keys carry idempotency across worker restarts.

Payroll preparation snapshots the recorded salary revision as of period end, the configured period's payable days, approved unpaid leave, scheduled overtime and authorized corrections. Approval uses a separate account. Execution calculates from the snapshot then conditionally updates the approved run and persists all results in one transaction. A failed calculator call leaves the approved snapshot available for retry. The synthetic model applies the period-end salary revision without dynamic prorating of starts, exits, or mid-period salary revisions.

```mermaid
sequenceDiagram
    participant P as Payroll specialist
    participant H as Administrator
    participant API as Express
    participant DB as PostgreSQL
    participant Calc as Payroll calculator
    P->>API: Prepare period
    API->>DB: Store unique period and employee input snapshots
    H->>API: Approve
    API->>DB: Record distinct approver
    P->>API: Execute
    API->>Calc: Calculate immutable snapshots
    Calc-->>API: Decimal line items and totals
    API->>DB: Atomically execute and store results once
    API-->>P: Executed or replayed
```

