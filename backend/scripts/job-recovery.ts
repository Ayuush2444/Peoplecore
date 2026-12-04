import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';

process.env.PEOPLECORE_DB_OWNER='1';
const {pool,required,transaction}=await import('../src/db.js');
const api=process.env.PEOPLECORE_TEST_API??'http://127.0.0.1:14317';
try{
  const marker=randomUUID();
  const eventId=await transaction(async client=>{
    const {rows:[event]}=await client.query(`INSERT INTO audit_events(action,entity,entity_id,request_id)
      VALUES ('synthetic_job_failure','assessment_fixture',$1::text,$1::text::uuid) RETURNING id`,[marker]);
    const {rows:[item]}=await client.query(`INSERT INTO integration_outbox(audit_id,event,entity_id)
      VALUES($1,'unsupported_synthetic_fixture',$2) RETURNING id`,[event.id,marker]);
    return item.id as string;
  });
  async function snapshot(){
    const {rows:[record]}=await pool.query(`SELECT o.id,o.event,o.failed_at,o.failure,o.processed_at,o.recovery_count,
      (SELECT count(*)::int FROM integration_previews p WHERE p.outbox_id=o.id) AS previews
      FROM integration_outbox o WHERE o.id=$1`,[eventId]);
    return record;
  }
  async function waitFor(field:'failed_at'|'processed_at'){
    for(let attempt=0;attempt<55;attempt++){
      const row=await snapshot();
      if(row[field])return row;
      await pause(750);
    }
    throw new Error('Worker did not advance '+field);
  }
  const failed=await waitFor('failed_at');
  assert.equal(failed.previews,0);
  console.log(JSON.stringify({phase:'after attempts exhausted',observation:failed},null,2));

  await pool.query(`UPDATE integration_outbox SET event='leave_approved'
    WHERE id=$1 AND entity_id=$2 AND event='unsupported_synthetic_fixture'`,[eventId,marker]);
  const login=await fetch(api+'/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({email:'admin@peoplecore.test',password:required('DEMO_PASSWORD')})});
  assert.equal(login.status,200);
  const session=await login.json();
  const response=await fetch(api+'/api/v1/integrations/outbox/'+eventId+'/retry',{
    method:'POST',headers:{authorization:'Bearer '+session.data.accessToken},
  });
  assert.equal(response.status,204);
  const recovered=await waitFor('processed_at');
  assert.equal(recovered.recovery_count,1);
  assert.equal(recovered.previews,2);
  assert.equal(recovered.failed_at,null);
  console.log(JSON.stringify({phase:'after correcting fixture and retrying once',observation:recovered},null,2));
}finally{await pool.end();}

