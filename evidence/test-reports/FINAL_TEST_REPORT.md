# PeopleCore final local test report

Run date December 4, 2026, India Standard Time. The browser suite ran against the built local Docker application.

| Executed suite | Passed | Failed | Skipped | Output |
| --- | ---: | ---: | ---: | --- |
| Express and PostgreSQL integration | 12 | 0 | 0 | [Backend tests](backend-tests.txt) |
| FastAPI payroll and analytics | 13 | 0 | 0 | [Python tests](payroll-tests.txt) |
| React Testing Library components | 2 | 0 | 0 | [Component tests](frontend-unit.txt) |
| Chromium Playwright | 10 | 0 | 0 | [Browser tests](playwright.txt) |
| **Total** | **37** | **0** | **0** | |

Backend line coverage was 74.66%. Python statement coverage was 98%. Browser and React component coverage percentages were not collected. FastAPI's HTTPX TestClient emitted one deprecation warning.

Frontend and backend TypeScript checks, ESLint, Python lint and the Next.js production build passed. The two npm registry audits reported zero advisories for the locked trees. The PostgreSQL capture lists nine migrations, 30 synthetic employees, and five executed results for five prepared items in the demonstration payroll.

[Frontend lint](frontend-lint.txt) · [Backend lint](backend-lint.txt) · [Python lint](python-lint.txt) · [Build](frontend-build.txt) · [Docker health](../assessments/assessment-09/local-compose-health.txt) · [HTTPS response](../assessments/assessment-14/https-headers.txt) · [Encrypted restore](../assessments/assessment-14/restore.txt)

The incident evidence preserves earlier browser and database failures and records the corrections and reruns. [Incident reports](../assessments/assessment-15/README.md)

See [assessment traceability](../../ASSESSMENT_TRACEABILITY.md) and [remaining acceptance items](../../PROJECT_STATUS.md) for scope and coverage gaps.

