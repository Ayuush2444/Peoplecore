import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Pool, type PoolClient } from 'pg';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment setting: ${name}`);
  return value;
}

const ownerConnection = process.env.PEOPLECORE_DB_OWNER === '1' || Boolean(process.env.NODE_TEST_CONTEXT);

export const pool = new Pool({
  host: process.env.POSTGRES_HOST ?? '127.0.0.1',
  port: Number(required('POSTGRES_PORT')),
  database: required('POSTGRES_DB'),
  user: ownerConnection ? required('POSTGRES_USER') : 'peoplecore_app',
  password: required(ownerConnection ? 'POSTGRES_PASSWORD' : 'APP_DB_PASSWORD'),
  connectionTimeoutMillis: 3000,
  statement_timeout: 8000,
});

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

