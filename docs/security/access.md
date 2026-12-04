# PeopleCore access rules

| Resource | Employee | Manager | HR | Payroll | Administrator |
| --- | --- | --- | --- | --- | --- |
| Directory | Self | Self and reports | Organization | Self | Organization |
| Time and leave | Own | Own and reports; manager decisions for reports | Organization and HR decisions | Own | Organization and HR decisions |
| Documents | Own | Own | Organization | Own | Organization |
| Reviews | Own self-assessment | Own and reports; feedback for reports | Organization and approval | Own self-assessment | Organization and approval |
| Salary revisions and payroll runs | None | None | None | Prepare, approve another actor's run, execute | Prepare, approve another actor's run, execute |
| Payslips | Own | Own | Own | All executed | All executed |
| Audit | None | None | None | None | Recent events |
| Workforce analytics | None | None | Aggregate reports | None | Aggregate reports |

Access tokens expire after fifteen minutes. Refresh tokens rotate atomically and are stored by SHA-256 hash. A session is checked in PostgreSQL on every authenticated request. Passwords use per-account salts and scrypt. The reset issue endpoint is limited to administrators and returns a clearly marked 15-minute local preview. Completing the reset revokes existing sessions.

File downloads pass through authorization, attachment headers and audit logging. The document payload is held in PostgreSQL. Uploads accept matching PDF, PNG and JPEG signatures up to one MiB. Access tokens, document bodies and payroll inputs are excluded from request error logs.

