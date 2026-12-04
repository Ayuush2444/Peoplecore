import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { required } from '../src/db.js';

test('runtime database role can read migrations but cannot alter schema or audit history',async()=>{
  const client=new pg.Client({host:'127.0.0.1',port:Number(required('POSTGRES_PORT')),database:required('POSTGRES_DB'),
    user:'peoplecore_app',password:required('APP_DB_PASSWORD'),connectionTimeoutMillis:3000});
  await client.connect();
  try{
    const {rows:[identity]}=await client.query(`SELECT current_user AS name,
      has_table_privilege(current_user,'audit_events','UPDATE') AS may_edit_audit,
      has_schema_privilege(current_user,'public','CREATE') AS may_create_tables`);
    assert.deepEqual(identity,{name:'peoplecore_app',may_edit_audit:false,may_create_tables:false});
    assert.ok((await client.query('SELECT 1 FROM schema_migrations LIMIT 1')).rowCount);
  }finally{await client.end();}
});

