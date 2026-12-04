'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart,Bar,CartesianGrid,XAxis,YAxis,Tooltip,ResponsiveContainer } from 'recharts';
import { api, Badge, Table, type Session } from './ui';
import PayrollSetup from './payroll-setup';

type Run={id:number;start_day:string;end_day:string;state:string;employees:number};
type Slip={run_id:number;employee_id:number;employee_name:string;start_day:string;end_day:string;result:{gross:string;net:string}};
type DocumentRow={id:number;name:string;employee:string;category:string};
type Review={id:number;name:string;cycle:string;employee_id:number;manager_id:number|null;goal:string;state:string;rating:number|null;self_assessment:string|null;feedback:string|null};
type Report={headcount:number;active:number;attendance_percentage:number|null;leave_utilization_percentage:number|null;trends:{month:string;hires:number;exits:number}[]};
export type RecordView='Payroll'|'Documents'|'Performance'|'Analytics'|'Audit';
type AuditRow={id:string;actor_id:number|null;action:string;entity:string;request_id:string;occurred_at:string};

async function download(route:string, name:string, token:string) {
  const response=await fetch('/api/v1'+route,{headers:{Authorization:'Bearer '+token}});
  if(!response.ok) throw new Error('File unavailable.');
  const href=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');
  link.href=href;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
}

export default function RecordsPanel({view,session}:{view:RecordView;session:Session}) {
  const token=session.accessToken;
  const payrollAdmin=['admin','payroll'].includes(session.role);
  const hr=['admin','hr'].includes(session.role);
  const client=useQueryClient();
  const year=new Date().getFullYear();
  const [range,setRange]=useState({start:year+'-01-01',end:year+'-12-31'});
  const [status,setStatus]=useState<{ok:boolean;message:string}|null>(null);
  const [busy,setBusy]=useState(false);

  const runs=useQuery({queryKey:['runs'],queryFn:()=>api<{data:Run[]}>('/payroll/runs',token),enabled:view==='Payroll'&&payrollAdmin});
  const slips=useQuery({queryKey:['slips'],queryFn:()=>api<{data:Slip[]}>('/payroll/payslips',token),enabled:view==='Payroll'});
  const documents=useQuery({queryKey:['documents'],queryFn:()=>api<{data:DocumentRow[]}>('/records/documents',token),enabled:view==='Documents'});
  const reviews=useQuery({queryKey:['reviews'],queryFn:()=>api<{data:Review[]}>('/records/reviews',token),enabled:view==='Performance'});
  const cycles=useQuery({queryKey:['cycles'],queryFn:()=>api<{data:{id:number;name:string}[]}>('/records/review-cycles',token),enabled:view==='Performance'});
  const report=useQuery({queryKey:['analytics',range],queryFn:()=>api<{data:Report}>('/analytics/workforce?'+new URLSearchParams(range),token),enabled:view==='Analytics'&&hr});
  const trail=useQuery({queryKey:['audit-list'],queryFn:()=>api<{data:AuditRow[]}>('/audit',token),enabled:view==='Audit'&&session.role==='admin'});
  const queries={Payroll:payrollAdmin?[runs,slips]:[slips],Documents:[documents],Performance:[reviews,cycles],Analytics:[report],Audit:[trail]}[view];
  const run=async(work:()=>Promise<unknown>,message:string)=>{
    if(busy)return;
    setStatus(null);setBusy(true);
    try{await work();await client.invalidateQueries();setStatus({ok:true,message});}
    catch(error){setStatus({ok:false,message:(error as Error).message});}
    finally{setBusy(false);}
  };
  const post=(url:string,data:unknown,message:string)=>run(()=>api(url,token,data),message);
  const values=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();return new FormData(event.currentTarget);};
  return <>
    {status&&<p role={status.ok?'status':'alert'} className={status.ok?'notice':'error'}>{status.message}</p>}
    {queries.some(q=>q.isError)&&<p role="alert" className="error">{queries.find(q=>q.isError)?.error?.message}</p>}
    {queries.some(q=>q.isPending)&&<p role="status">Loading records…</p>}
    {view==='Payroll'&&<>
      {payrollAdmin&&<section className="panel"><h2>Prepare a pay period</h2>
        <form className="form-grid" onSubmit={event=>{const d=values(event);void post('/payroll/runs',{start:d.get('start'),end:d.get('end')},'Payroll prepared.');}}>
          <label>Period start<input name="start" type="date" required/></label><label>Period end<input name="end" type="date" required/></label>
          <button disabled={busy} className="primary">Prepare payroll</button></form>
        <Table headers={['Period','Employees','Status','Action']} empty="No payroll runs yet." rows={(runs.data?.data??[]).map(row=>[
          row.start_day+' to '+row.end_day,row.employees,<Badge key={row.id} value={row.state}/>,
          row.state==='executed'?<span key={row.id} className="actions">Locked <button disabled={busy} onClick={()=>run(()=>download('/integrations/payroll/'+row.id+'/export','mock-payroll-'+row.id+'.csv',token),'Mock export downloaded.')}>Export mock CSV</button></span>:<button key={row.id} className="primary" disabled={busy} onClick={()=>post('/payroll/runs/'+row.id+'/'+(row.state==='prepared'?'approve':'execute'),{},'Payroll updated.')}>{row.state==='prepared'?'Approve':'Execute'}</button>,
        ])}/></section>}
      <section className="panel"><h2>Payslips</h2>
        <Table headers={['Employee','Period','Gross','Net','PDF']} empty="No payslips available." rows={(slips.data?.data??[]).map(row=>[
          row.employee_name,row.start_day+' to '+row.end_day,row.result.gross,row.result.net,
          <button key={row.run_id} disabled={busy} className="primary" onClick={()=>run(()=>download('/payroll/payslips/'+row.run_id+'/'+row.employee_id+'/pdf','payslip-'+row.run_id+'.pdf',token),'Payslip downloaded.')}>Download PDF</button>,
        ])}/></section>
    </>}
    {view==='Payroll'&&payrollAdmin&&<PayrollSetup session={session} slips={slips.data?.data??[]} busy={busy} post={post}/>}
    {view==='Documents'&&<section className="panel"><h2>Employee documents</h2>
      <form className="form-grid" onSubmit={event=>{const d=values(event);void run(async()=>{
        const file=d.get('file');
        if(!(file instanceof File)||file.size===0||file.size>1048576)throw new Error('Choose a PDF, PNG, or JPEG up to one MiB.');
        const data=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);
        });
        await api('/records/documents',token,{name:file.name,category:d.get('category'),data});
      },'Document uploaded.');}}>
        <label>Category<select name="category"><option value="employment">Employment</option><option value="identity">Identity</option><option value="other">Other</option></select></label>
        <label>File<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required/></label>
        <button disabled={busy} className="primary">Upload</button>
      </form>
      <Table headers={['File','Employee','Category','Action']} empty="No documents available." rows={(documents.data?.data??[]).map(row=>[row.name,row.employee,row.category,
        <button key={row.id} disabled={busy} className="primary" onClick={()=>run(()=>download('/records/documents/'+row.id+'/file',row.name,token),'Document downloaded.')}>Download</button>])}/>
    </section>}
    {view==='Performance'&&<>
      {hr&&<section className="panel"><h2>Create review cycle</h2><form className="form-grid" onSubmit={event=>{const d=values(event);void post('/records/review-cycles',{name:d.get('name'),starts:d.get('start'),ends:d.get('end')},'Review cycle created.');}}>
        <label>Cycle name<input name="name" required minLength={2}/></label><label>Start date<input name="start" type="date" required/></label>
        <label>End date<input name="end" type="date" required/></label><button className="primary" disabled={busy}>Create cycle</button></form></section>}
      {(hr||session.role==='manager')&&<section className="panel"><h2>Assign a performance goal</h2>
        <form className="form-grid" onSubmit={event=>{const d=values(event);void post('/records/reviews',{cycleId:Number(d.get('cycle')),employeeId:Number(d.get('employee')),goal:d.get('goal')},'Goal assigned.');}}>
          <label>Cycle<select name="cycle" required>{(cycles.data?.data??[]).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
          <label>Employee record ID<input name="employee" type="number" required min={1}/></label><label>Goal<input name="goal" required minLength={2}/></label>
          <button className="primary" disabled={busy||!cycles.data?.data.length}>Assign goal</button>
        </form></section>}
      {(reviews.data?.data??[]).map(row=>{
        const assess=row.state==='self_assessment'&&row.employee_id===session.employeeId;
        const feedback=row.state==='manager_review'&&session.role==='manager'&&row.manager_id===session.employeeId;
        const approve=row.state==='hr_review'&&hr&&row.employee_id!==session.employeeId;
        return <section className="panel" key={row.id}><div className="panel-head"><h2>{row.name} · {row.cycle}</h2><Badge value={row.state}/></div>
          <p>{row.goal}</p>{row.self_assessment&&<p>Self-assessment · {row.self_assessment}</p>}
          {row.feedback&&<p>Feedback · {row.feedback} · {row.rating}/5</p>}
          {(assess||feedback)&&<form className="form-grid" onSubmit={event=>{const d=values(event);void post('/records/reviews/'+row.id+'/action',{action:assess?'assess':'feedback',content:d.get('content'),...(feedback&&{rating:Number(d.get('rating'))})},'Review updated.');}}>
            <label>{assess?'Self-assessment':'Feedback'}<input name="content" required minLength={2}/></label>
            {feedback&&<label>Rating<input name="rating" type="number" min={1} max={5} required/></label>}
            <button className="primary" disabled={busy}>Submit</button></form>}
          {approve&&<button className="primary" disabled={busy} onClick={()=>post('/records/reviews/'+row.id+'/action',{action:'approve'},'Review approved.')}>Approve review</button>}
        </section>;
      })}
      {reviews.data?.data.length===0&&<section className="panel empty">No reviews available.</section>}
    </>}
    {view==='Audit'&&<section className="panel"><h2>Recent audit events</h2>
      <Table headers={['Time','Actor ID','Action','Entity','Request ID']} empty="No activity recorded."
        rows={(trail.data?.data??[]).map(row=>[new Date(row.occurred_at).toLocaleString(),row.actor_id??'—',
          row.action.replaceAll('_',' '),row.entity,row.request_id])}/></section>}
    {view==='Analytics'&&<>
      <section className="panel"><h2>Reporting period</h2><form className="form-grid" onSubmit={event=>{const d=values(event);setRange({start:String(d.get('start')),end:String(d.get('end'))});}}>
        <label>Start date<input name="start" type="date" defaultValue={range.start} required/></label><label>End date<input name="end" type="date" defaultValue={range.end} required/></label><button className="primary">Apply dates</button></form></section>
      {report.data&&<><section className="panel"><h2>Workforce summary</h2><Table headers={['Headcount','Active','Attendance','Leave utilization']} empty="" rows={[[report.data.data.headcount,report.data.data.active,
        report.data.data.attendance_percentage===null?'No schedules':report.data.data.attendance_percentage+'%',
        report.data.data.leave_utilization_percentage===null?'No balances':report.data.data.leave_utilization_percentage+'%']]}/></section>
        <section className="panel"><h2>Hiring and exits</h2><div role="img" aria-label="Bar chart of monthly hires and exits" style={{height:260}}>
          <ResponsiveContainer width="100%" height="100%"><BarChart data={report.data.data.trends}><CartesianGrid stroke="#dce6e1" vertical={false}/>
          <XAxis dataKey="month"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="hires" fill="#14624c"/><Bar dataKey="exits" fill="#b66c45"/></BarChart></ResponsiveContainer></div></section></>}
    </>}
  </>;
}

