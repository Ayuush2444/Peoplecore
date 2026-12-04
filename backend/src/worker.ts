import { Queue,Worker } from 'bullmq';
import { pool,transaction } from './db.js';

const connection={
  host:process.env.REDIS_HOST??'127.0.0.1',
  port:Number(process.env.REDIS_PORT??16397),
  maxRetriesPerRequest:null,
};
const queue=new Queue('peoplecore-mock-notifications',{connection});
const worker=new Worker<{outboxId:string;generation:number}>('peoplecore-mock-notifications',async job=>{
  await transaction(async client=>{
    const {rows:[row]}=await client.query(`SELECT event,entity_id,processed_at,recovery_count
      FROM integration_outbox WHERE id=$1 FOR UPDATE`,[job.data.outboxId]);
    if(!row||row.processed_at||row.recovery_count!==job.data.generation)return;
    const subjects:Record<string,string> = {onboarding_requested:'Onboarding started',leave_approved:'Leave approved',
      shift_assigned:'Shift assigned',payroll_executed:'Payroll completed'};
    const subject=subjects[row.event];
    if(!subject)throw new Error('Unsupported mock event');
    const channels=row.event==='payroll_executed'?['mock-email']:row.event==='shift_assigned'
      ?['mock-calendar']:['mock-email','mock-calendar'];
    for(const channel of channels)await client.query(`INSERT INTO integration_previews(outbox_id,channel,subject)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,[job.data.outboxId,channel,subject]);
    await client.query('UPDATE integration_outbox SET processed_at=now() WHERE id=$1',[job.data.outboxId]);
  });
},{connection,concurrency:3});

worker.on('error',error=>console.error(JSON.stringify({event:'worker_error',category:error.name})));
queue.on('error',error=>console.error(JSON.stringify({event:'queue_error',category:error.name})));
let stopping=false;
async function dispatch(){
  if(stopping)return;
  try{
    const {rows}=await pool.query(`SELECT id,recovery_count FROM integration_outbox
      WHERE processed_at IS NULL AND failed_at IS NULL ORDER BY id LIMIT 100`);
    for(const item of rows){
      const job=await queue.add('notify',{outboxId:item.id,generation:item.recovery_count},{
        jobId:`outbox-${item.id}-${item.recovery_count}`,attempts:4,backoff:{type:'exponential',delay:1500},
        removeOnComplete:{age:86400},removeOnFail:false,
      });
      if(await job.getState()==='failed'){
        await pool.query(`UPDATE integration_outbox SET failed_at=now(),failure='Mock notification job exhausted retries'
          WHERE id=$1 AND processed_at IS NULL AND recovery_count=$2`,[item.id,item.recovery_count]);
      }else{
        await pool.query('UPDATE integration_outbox SET enqueued_at=coalesce(enqueued_at,now()) WHERE id=$1',[item.id]);
      }
    }
  }catch(error){
    console.error(JSON.stringify({event:'outbox_dispatch_failed',category:(error as Error).name}));
  }finally{
    if(!stopping)timer=setTimeout(()=>{current=dispatch();},1800);
  }
}
let timer:NodeJS.Timeout;
let current=dispatch();
async function close(){
  stopping=true;
  clearTimeout(timer);
  setTimeout(()=>process.exit(1),10000).unref();
  await current;
  await worker.close();
  await queue.close();
  await pool.end();
}
process.once('SIGINT',close);
process.once('SIGTERM',close);

