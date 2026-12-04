# Payroll calculator outage

The integration test `calculator outage leaves the run approved and concurrent retry commits exactly once` executes this incident against PostgreSQL and a real FastAPI calculator.

1. Prepare a period as the payroll specialist. Approve it as a distinct administrator.
2. Attempt execution while the isolated calculator endpoint is offline. The API returns 503 with a request ID.
3. Read `payroll_runs.state` and count non-null results in `payroll_items`. Expected state is approved with zero result rows.
4. Start the calculator and issue two concurrent execute requests for the same run.
5. Check both responses, one committed execution and one replay. The count of results equals the prepared employee count, and the employee sees their own payslip.

The dependency outage is handled before the execution write. The conditional state update and item results share one transaction, so conflicting execute requests cannot commit twice. The regression is recorded in the backend test output.

