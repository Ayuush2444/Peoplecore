# PeopleCore 0.1.0 local release record

Scope includes the local application, synthetic datasets, container definitions, evidence scripts, and assessment documentation. This release record applies to the workspace demonstration.

## Branch and migration review

Start changes from the current main baseline on a feature or fix branch. Treat payroll rules, data migrations, authorization and sensitive exports as review-required. Inspect foreign keys, locking, compatibility with migrated data, rollback procedure, indexes and grants. For payroll, compare an approved fixture before and after the change, verify the locked-period correction process and check idempotent replay.

The authorized local demonstration uses a simulated payroll reviewer and merge in an isolated repository. [Review merge evidence](../../evidence/assessments/assessment-10/local-review.txt)

## Release checklist

- Confirm setup, Docker startup, health checks and current schema.
- Run the documented test gates and record failures and gaps.
- Reconcile a synthetic payroll CSV against the ledger and verify document access.
- Verify the encrypted backup in an isolated restore target.
- Record the application version, migration names, payroll ruleset and rollback options.
- Review evidence for credentials or unredacted access tokens.

