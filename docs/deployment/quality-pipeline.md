# Local quality pipeline

```mermaid
flowchart LR
    Setup[Workspace-only setup] --> Migration[PostgreSQL migration and seed]
    Migration --> Gate[Lint, types and test suites]
    Gate --> Container[Local container build and health checks]
    Container --> Browser[Browser and API evidence]
    Browser --> Review[Local approval and release record]
```

The PowerShell test script records the frontend build, lint, component and browser suites, backend lint, type and database integration checks, and Python lint and coverage. npm audits are captured separately. Container and loopback HTTPS checks run on the local Docker engine. The GitHub Actions definition is a static evaluation artifact. The approval and release record is demonstrated locally.

