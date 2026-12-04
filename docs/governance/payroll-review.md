# Local payroll change governance

Protect `main` and release branches when a repository host is authorized. Insist on approval from a payroll reviewer and a domain engineer, require the quality gates to pass on the candidate merge commit, and dismiss prior approvals after any change to the calculation. Keep deployment permissions separate from review permissions. The current workspace is local.

## Review checklist

- Compare the changed formula, component rules, effective dates and rounding against worked examples.
- Confirm that preparation snapshots every employee input and that preparation and approval have separate actors.
- Run the concurrent execution and service outage scenario. Check that the retry reuses the approved run.
- Review the payslip and mock export totals for the same ledger.
- Record the evaluated commit and reviewer in the release record.

## Rollback

Preserve executed runs and their statements. Assess the impact with the immutable snapshots, then prepare an authorized correction in a new approved change procedure. Restore backups into an isolated database to verify data before any live replacement. A local application rollback must remain compatible with the migrated schema.

