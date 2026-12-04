import type { PoolClient } from 'pg';

export async function provisionRuntimeRole(client:PoolClient,password:string) {
  if(password.length<32)throw new Error('APP_DB_PASSWORD must have at least 32 characters');
  const {rows:[record]}=await client.query(`SELECT quote_literal($1::text) AS secret,quote_ident(current_database()) AS db`,[password]);
  const existing=await client.query("SELECT 1 FROM pg_roles WHERE rolname='peoplecore_app'");
  if(!existing.rowCount)await client.query('CREATE ROLE peoplecore_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT');
  await client.query('ALTER ROLE peoplecore_app PASSWORD '+record.secret);
  await client.query('GRANT CONNECT ON DATABASE '+record.db+' TO peoplecore_app');
  await client.query('GRANT USAGE ON SCHEMA public TO peoplecore_app');
  await client.query(`GRANT SELECT ON
    schema_migrations,departments,designations,teams,employees,employee_history,accounts,sessions,
    password_resets,audit_events,leave_types,holidays,leave_balances,leave_requests,shifts,
    shift_assignments,shift_assignment_history,attendance,attendance_corrections,lifecycle_cases,lifecycle_tasks,salary_revisions,
    payroll_runs,payroll_items,payroll_adjustments,employee_documents,review_cycles,reviews,integration_outbox,integration_previews
    TO peoplecore_app`);
  await client.query(`GRANT INSERT ON
    departments,designations,teams,employees,employee_history,accounts,sessions,password_resets,audit_events,
    leave_requests,shifts,shift_assignments,shift_assignment_history,attendance,attendance_corrections,lifecycle_cases,lifecycle_tasks,
    salary_revisions,payroll_runs,payroll_items,payroll_adjustments,employee_documents,review_cycles,reviews,integration_outbox,integration_previews
    TO peoplecore_app`);
  await client.query(`GRANT UPDATE ON departments,employees,accounts,sessions,password_resets,
    leave_balances,leave_requests,shift_assignments,attendance,attendance_corrections,lifecycle_cases,lifecycle_tasks,
    payroll_runs,payroll_items,payroll_adjustments,reviews,integration_outbox TO peoplecore_app`);
  await client.query('GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO peoplecore_app');
}

