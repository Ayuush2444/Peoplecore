# Local operations

## Monitoring

Use the Express readiness route to check database and migration access. Docker health checks exercise Next.js, Redis, PostgreSQL and both FastAPI processes. The administrator-only metrics endpoint supplies in-process request counts, client and server errors, and mean response time. Each API response carries a request ID. The native log directory is `.data/logs`, and container logs are available through `docker compose logs`. Request logs include the method, status, elapsed time and correlation ID. Payloads, credentials and payroll totals are excluded.

## Retention

Keep assessment outputs and demonstration recordings for the evaluation window. A development operator should retain encrypted backups and their integrity files for 30 days after the latest verification, and keep service logs for 14 days. These are local operating policies. No scheduled deletion runs. Remove older synthetic artifacts only after confirming an authenticated restore of a retained backup.

## Recovery and secrets

Store the local development environment file and TLS private key under the ignored project paths. Keep a separate authorized copy of the backup encryption key if restore must survive loss of the workspace. The native database and Redis ports are loopback-bound. The private Compose overlay removes all database, Redis, API and web host ports while retaining the loopback TLS proxy. Access to the runtime role is limited to the current application tables and operations. Apply migrations with the distinct owner account.

For recovery, restore to a fresh isolated database first, verify counts and totals, and use that verified copy for further evaluation. The restore script never writes into the existing database.

