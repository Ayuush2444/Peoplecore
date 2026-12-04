# PeopleCore implementation status

The local PeopleCore stack includes a Next.js workspace, Express API, PostgreSQL, Redis/BullMQ, and independently testable FastAPI payroll and analytics services. It uses synthetic data. See the [evidence index](evidence/README.md) for the observed results and [setup](README.md) for the native and Docker entry points.

## Assessment traceability

| Assessment | Implemented and evidenced | Remaining or limited |
| --- | --- | --- |
| 01 Frontend | Role-scoped workspace, directory and profiles, reporting tree, attendance, shifts, PTO, lifecycle, payroll, PDF downloads, documents, reviews, analytics; browser evidence | Administration settings UI and full browser role matrix remain |
| 02 Backend | Versioned Express APIs with resource authorization, audit and Zod validation | General pagination and filters are strongest in directory. Operational collections have bounded lists |
| 03 Database | Nine migrations, ER diagram, synthetic dataset, overlap constraints, unique runs and snapshot items | Wider load and schema-evolution simulations remain |
| 04 Data security | Scoped documents and payroll, session/refresh revocation, admin reset, least privilege, audit and dependency checks | Additional negative-path and lifecycle/account-management coverage remains |
| 05 Payroll engine | Decimal rules, sample artifacts, calculation benchmark, ledger, separate approval, correction snapshot, concurrent recovery | Midperiod salary and employment proration is outside the demo rules |
| 06 Workforce analytics | PostgreSQL-backed aggregates, chart, date and API department filter, FastAPI tests and benchmark | Department comparison is exposed through the API. Historical department membership and detailed attrition denominators are limited |
| 07 Attendance and leave | Overnight scheduling, time zones, holiday-aware leave, balance locking, correction forms and overlap tests | Detailed DST regression coverage and recurring roster generation remain |
| 08 Integrations | PostgreSQL outbox, Redis/BullMQ mock notifications and retry, document retrieval and reconciled mock CSV | External systems are represented by synthetic previews. More controlled worker incidents remain |
| 09 Docker | Local containers, builds, migrations, health checks and persistence | Local targets only |
| 10 Git governance | Local Git review and merge simulation, review and rollback policy | No actual peer review or remote protection events |
| 11 CI/CD | GitHub Actions definition and executed local quality gates | Workflow was never executed on GitHub |
| 12 Testing | API/DB, payroll, analytics, React components, browser, TypeScript and lint outputs | Coverage is transparent in reports; case coverage is incomplete |
| 13 API documentation | Express endpoint inventory, request examples, Postman collection, FastAPI Swagger, live captures | Express request and response field schemas are less detailed than FastAPI's generation |
| 14 Secure deployment | Local HTTPS overlay, restricted role, and authenticated encrypted backup/restore | Local trust only, without public DNS or remote deployment |
| 15 Incident simulation | Real payroll and queue outages, attendance correction, and concurrency regression | Independent incorrect-pay and unauthorized-access forensic timelines remain limited |

## Verified scope and limits

The capstone integration test verifies that an approved payroll run survives calculator failure without partial results, then commits once under concurrent execution. The browser evidence shows a distinct approver and employee payslip access. The engine is intended for configurable demonstration rules. It uses the latest salary revision effective at period end. Further payroll rules such as statutory calculations and partial-month proration are outside the current ruleset.

The assessment handbook supplies the 15 objectives. The pasted request authorizes local equivalents for remote repository, CI, and deployment requirements. All project work remained local. See individual assessment folders for evidence and open acceptance items.

