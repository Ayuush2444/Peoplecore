import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { provisionRuntimeRole } from './provision.js';
import { hashPassword } from './password.js';

process.env.PEOPLECORE_DB_OWNER = '1';
const { pool, required, transaction } = await import('./db.js');

const migrations = new URL('../../database/migrations/', import.meta.url);

try {
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(721371)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith('.sql')).sort()) {
      const sql = await readFile(new URL(name, migrations), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const applied = await client.query('SELECT checksum FROM schema_migrations WHERE name = $1', [name]);
      if (applied.rowCount) {
        if (applied.rows[0].checksum !== checksum) throw new Error(`Applied migration changed: ${name}`);
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name, checksum) VALUES ($1, $2)', [name, checksum]);
      console.log(`Applied ${name}`);
    }

    await client.query(`INSERT INTO departments(name) VALUES ('Operations'),('People'),('Finance')
      ON CONFLICT DO NOTHING`);
    await client.query(`INSERT INTO designations(name) VALUES ('Coordinator'),('Lead'),('Specialist')
      ON CONFLICT DO NOTHING`);
    const accounts = [
      ['manager', 'Avery Chen', 'Operations', 'Lead'],
      ['employee', 'Riley Morgan', 'Operations', 'Coordinator'],
      ['hr', 'Jordan Ellis', 'People', 'Specialist'],
      ['payroll', 'Taylor Francis', 'Finance', 'Specialist'],
      ['admin', 'Samira Lane', 'Operations', 'Specialist'],
    ];
    await provisionRuntimeRole(client,required('APP_DB_PASSWORD'));
    const password = await hashPassword(required('DEMO_PASSWORD'));
    for (const [role, name, department, designation] of accounts) {
      const { rows: [employee] } = await client.query(`
        INSERT INTO employees(code,name,email,department_id,designation_id,manager_id,joined_on)
        SELECT $1,$2,$3,d.id,t.id,
          CASE WHEN $1 = 'DEMO-EMPLOYEE' THEN (SELECT id FROM employees WHERE code = 'DEMO-MANAGER') END,
          DATE '2025-01-15'
        FROM departments d CROSS JOIN designations t WHERE d.name = $4 AND t.name = $5
        ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code RETURNING id
      `, [`DEMO-${role.toUpperCase()}`, name, `${role}@peoplecore.test`, department, designation]);
      await client.query(`INSERT INTO accounts(employee_id,password_hash,role) VALUES ($1,$2,$3)
        ON CONFLICT (employee_id) DO NOTHING`, [employee.id, password, role]);
    }
  });
  console.log('Database migrations and demo accounts verified');
} finally {
  await pool.end();
}

