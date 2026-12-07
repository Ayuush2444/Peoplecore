'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, CalendarDays, Clock3, ChartNoAxesCombined, ShieldCheck, Files, Receipt, Star, LayoutGrid, LogOut, Network, Search, Users, Workflow } from 'lucide-react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';


import { api, Badge, Table, type Session } from './ui';
import DirectoryActions, { type DirectoryEmployee } from './directory-actions';
import { AttendanceSummary,ShiftHistory } from './workforce-reports';
import AttendanceCorrections from './attendance-corrections';
import RecordsPanel, { type RecordView } from './records-panels';

const links = [
  ['Overview',LayoutGrid],['Employees',Users],['Attendance',Clock3],
  ['Leave',CalendarDays],['Shifts',Network],['Lifecycle',Workflow], ['Payroll',Receipt], ['Documents',Files], ['Performance',Star], ['Analytics',ChartNoAxesCombined], ['Audit',ShieldCheck],
] as const;
type View = typeof links[number][0];

type Employee = DirectoryEmployee;
type Punch = { id:number; name:string; clock_in:string; clock_out:string|null; employee_id:number };
type Leave = { id:number; name:string; type:string; start_day:string; end_day:string; days:number; state:string; employee_id:number; manager_id:number|null };
type Option = { id:number; name:string; year:number|null; remaining:number|null };
type Shift = { id:number; name:string; timezone:string; begins:string; ends:string };
type Lifecycle = { id:number; name:string; kind:string; state:string; effective_day:string; employee_id:number; manager_id:number|null; tasks:{id:number;label:string;completed:boolean}[] };
const roleNames:Record<string,string> = { hr:'HR Officer',admin:'Administrator',employee:'Employee',manager:'Manager',payroll:'Payroll Specialist' };
const schema = z.object({ email:z.email(), password:z.string().min(1,'Enter your password') });

function Brand() {
  return <div className="brand"><span className="brand-icon"><Workflow size={21}/></span><strong>PeopleCore</strong></div>;
}

function Login({ onLogin }:{onLogin:(session:Session)=>void}) {
  const [error,setError]=useState('');
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>({resolver:zodResolver(schema)});
  return <main className="login"><section className="login-card"><Brand/><h1>Sign in</h1><p>Access your PeopleCore workspace.</p>
    <form onSubmit={handleSubmit(async (fields) => {
      setError('');
      try { onLogin((await api<{data:Session}>('/auth/login',undefined,fields)).data); }
      catch(e) { setError((e as Error).message); }
    })}>
      <label>Email address<input type="email" autoComplete="username" {...register('email')}/></label>
      {formState.errors.email && <p className="error">{formState.errors.email.message}</p>}
      <label>Password<input type="password" autoComplete="current-password" {...register('password')}/></label>
      {formState.errors.password && <p className="error">{formState.errors.password.message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={formState.isSubmitting}>Sign in <ArrowRight size={17}/></button>
    </form></section></main>;
}

function time(value:string|null) {
  return value ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : 'Open';
}

function Dashboard({session,onLogout}:{session:Session;onLogout:()=>void}) {
  const [view,setView]=useState<View>('Overview');
  const [selected,setSelected]=useState<DirectoryEmployee|null>(null);
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [shiftWeek,setShiftWeek]=useState('');
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const client=useQueryClient();
  const token=session.accessToken;
  const hr=['hr','admin'].includes(session.role);
  const go=(next:View)=>{setView(next);setFailure('');setNotice('');};
  const directory=useQuery({queryKey:['employees',search,page],queryFn:()=>api<{data:Employee[];meta:{total:number}}>(
    '/employees?limit=10&page='+page+'&search='+encodeURIComponent(search),token),enabled:view==='Employees'||view==='Overview'});
  const profile=useQuery({queryKey:['profile'],queryFn:()=>api<{data:Employee}>('/employees/'+session.employeeId,token)});
  const punches=useQuery({queryKey:['attendance'],queryFn:()=>api<{data:Punch[]}>('/workforce/attendance',token),enabled:view==='Attendance'||view==='Overview'});
  const requests=useQuery({queryKey:['leave'],queryFn:()=>api<{data:Leave[]}>('/workforce/leave',token),enabled:view==='Leave'||view==='Overview'});
  const options=useQuery({queryKey:['options'],queryFn:()=>api<{data:Option[]}>('/workforce/leave/options',token),enabled:view==='Leave'});
  const shifts=useQuery({queryKey:['shifts'],queryFn:()=>api<{data:Shift[]}>('/workforce/shifts',token),enabled:view==='Shifts'});
  const shiftEnd=shiftWeek?new Date(Date.parse(shiftWeek)+6*86400000).toISOString().slice(0,10):'';
  const assignments=useQuery({queryKey:['assignments',shiftWeek],queryFn:()=>api<{data:{id:number;name:string;shift:string;work_day:string;starts_at:string;ends_at:string}[]}>('/workforce/shift-assignments'+(shiftWeek?'?start='+shiftWeek+'&end='+shiftEnd:''),token),enabled:view==='Shifts'});
  const lifecycle=useQuery({queryKey:['lifecycle'],queryFn:()=>api<{data:Lifecycle[]}>('/lifecycle',token),enabled:view==='Lifecycle'});
  const activeQueries = { Overview:[directory,punches,requests],Employees:[directory],Attendance:[punches],Leave:[requests,options],Shifts:[shifts,assignments],Lifecycle:[lifecycle],Payroll:[],Documents:[],Performance:[],Analytics:[],Audit:[] }[view];
  const open = punches.data?.data.some(p=>p.employee_id===session.employeeId&&!p.clock_out);
  const submit = async (route:string,body:unknown,message:string,method?:'POST'|'PATCH') => {
    if (busy) return;
    setBusy(true);setFailure('');setNotice('');
    try { await api(route,token,body,method); await client.invalidateQueries(); setNotice(message); }
    catch(e) {setFailure((e as Error).message);}
    finally {setBusy(false);}
  };
  const form = (event:FormEvent<HTMLFormElement>) => {event.preventDefault();return new FormData(event.currentTarget);};
  const intro = {
    Overview:'Your workforce activity at a glance.',Employees:'Search employee records and reporting details.',
    Attendance:'Track work sessions and review recorded punches.',Leave:'Request time off and follow approval decisions.',
    Shifts:'Review shift templates and scheduled work.',Lifecycle:'Manage joining and exit checklists.', Payroll:'Manage payroll and access authorized payslips.', Documents:'Upload and retrieve authorized employee records.', Performance:'Track goals, feedback and review decisions.', Analytics:'Review workforce trends for a selected period.', Audit:'Inspect recent authenticated activity and changes.',
  }[view];
  return <div className="shell">
    <aside className="sidebar"><Brand/><nav aria-label="Workspace"><small>WORKSPACE</small>
      {links.filter(([name])=>name==='Audit'?session.role==='admin':name!=='Analytics'||hr).map(([name,Icon])=><button key={name} onClick={()=>go(name)} className={view===name?'selected':''} aria-current={view===name?'page':undefined}><Icon size={19}/>{name}</button>)}
    </nav><div className="account"><span className="avatar">{profile.data?.data.name.split(' ').map(s=>s[0]).slice(0,2).join('') ?? 'PC'}</span>
      <div><strong>{profile.data?.data.name ?? 'PeopleCore'}</strong><small>{roleNames[session.role]}</small></div>
      <button aria-label="Sign out" onClick={async()=>{try{await api('/auth/logout',token,{});}catch(e){setFailure((e as Error).message);return;}onLogout();}}><LogOut size={17}/></button>
    </div></aside>
    <main className="content"><header className="topline"><span>PeopleCore / {view}</span><span className="role">{roleNames[session.role]}</span></header>
      <div className="heading"><h1>{view==='Overview' ? 'Overview' : view}</h1><p>{intro}</p></div>
      {(failure||activeQueries.some(q=>q.isError))&&<p className="error" role="alert">{failure||activeQueries.find(q=>q.isError)?.error?.message}</p>}
      {notice&&<p className="notice" role="status">{notice}</p>}
      {activeQueries.some(q=>q.isPending)&&<p role="status" className="muted">Loading workspace data…</p>}
      {view==='Overview'&&<>
        <div className="stats">
          <button onClick={()=>go('Employees')}><Users/><span>Visible employees</span><strong>{directory.data?.meta.total??'—'}</strong></button>
          <button onClick={()=>go('Attendance')}><Clock3/><span>Recorded work sessions</span><strong>{punches.data?.data.length??'—'}</strong></button>
          <button onClick={()=>go('Leave')}><CalendarDays/><span>Open leave requests</span><strong>{requests.data?.data.filter(x=>x.state.endsWith('_pending')).length??'—'}</strong></button>
        </div>
        <section className="panel"><h2>Recent leave activity</h2><Table headers={['Employee','Type','Dates','Status']} rows={(requests.data?.data??[]).slice(0,5).map(x=>[x.name,x.type,x.start_day+' to '+x.end_day,<Badge key={x.id} value={x.state}/>])} empty="No leave requests yet."/></section>
        <section className="panel"><h2>Recent attendance</h2><Table headers={['Employee','Clock in','Clock out']} rows={(punches.data?.data??[]).slice(0,5).map(x=>[x.name,time(x.clock_in),time(x.clock_out)])} empty="No attendance has been recorded."/></section>
      </>}
      {view==='Employees'&&<section className="panel"><div className="panel-head"><h2>Directory</h2><label className="search"><Search size={17}/><input aria-label="Search employees" placeholder="Search name or ID" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label></div>
        <Table headers={['Employee','Department','Designation','Status']} rows={(directory.data?.data??[]).map(x=>[
          <div key={x.id}><button className="employee-profile" onClick={()=>setSelected(x)}>{x.name}</button><small className="sub">{x.code} · {x.email}</small></div>,x.department,x.designation,<Badge key={x.id} value={x.status}/>,
        ])} empty="No employees match your search."/>
        <div className="pagination"><button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} · {directory.data?.meta.total??0} records</span><button disabled={page*10>=(directory.data?.meta.total??0)} onClick={()=>setPage(page+1)}>Next</button></div>
      </section>}
      {view==='Employees'&&<DirectoryActions session={session} selected={selected} close={()=>setSelected(null)} submit={submit}/>}
      {view==='Attendance'&&<section className="panel"><div className="panel-head"><h2>Work sessions</h2>
        <button className="primary" disabled={busy||punches.isPending} onClick={()=>submit('/workforce/attendance/'+(open?'clock-out':'clock-in'),{},open?'Clock-out recorded.':'Clock-in recorded.')}>{open?'Clock out':'Clock in'}</button></div>
        <Table headers={['Employee','Clock in','Clock out']} rows={(punches.data?.data??[]).map(x=>[x.name,time(x.clock_in),time(x.clock_out)])} empty="No work sessions yet."/>
      </section>}
      {view==='Attendance'&&<AttendanceCorrections session={session} punches={punches.data?.data??[]} submit={submit} busy={busy}/>}
      {view==='Attendance'&&<AttendanceSummary session={session}/>}
      {view==='Leave'&&<>
        <section className="panel"><h2>Request leave</h2><form className="form-grid" onSubmit={e=>{const d=form(e);void submit('/workforce/leave',{typeId:Number(d.get('type')),start:d.get('start'),end:d.get('end'),reason:d.get('reason')},'Leave request submitted.');}}>
          <label>Leave type<select name="type" required>{[...new Map(options.data?.data.map(x=>[x.id,x])).values()].map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label>Start date<input name="start" type="date" required/></label><label>End date<input name="end" type="date" required/></label><label>Reason<input name="reason" required minLength={2} maxLength={400}/></label>
          <button className="primary" disabled={busy||!options.data?.data.length}>Submit request</button></form>
          <p className="muted">{(options.data?.data??[]).filter(x=>x.remaining!==null).map(x=>x.year+' '+x.name+': '+x.remaining+' days').join(' · ')}</p></section>
        <section className="panel"><h2>Leave activity</h2><Table headers={['Employee','Type','Dates','Days','Status','Actions']} rows={(requests.data?.data??[]).map(x=>{
          const owner=x.employee_id===session.employeeId;
          const decide=!owner&&((hr&&x.state==='hr_pending')||(session.role==='manager'&&x.manager_id===session.employeeId&&x.state==='manager_pending'));
          const actions=decide?['approve','reject']:owner&&['manager_pending','hr_pending','approved'].includes(x.state)?['cancel']:[];
          return [x.name,x.type,x.start_day+' to '+x.end_day,x.days,<Badge key={x.id} value={x.state}/>,<div className="actions" key={x.id}>{actions.map(a=><button key={a} disabled={busy} onClick={()=>submit('/workforce/leave/'+x.id+'/decision',{decision:a},'Leave updated.')}>{a}</button>)}</div>];
        })} empty="No leave requests yet."/></section>
      </>}
      {view==='Shifts'&&<>
        <section className="panel"><h2>Shift templates</h2><Table headers={['Name','Time zone','Starts','Ends']} rows={(shifts.data?.data??[]).map(x=>[x.name,x.timezone,x.begins.slice(0,5),x.ends.slice(0,5)])} empty="No shift templates yet."/></section>
        {hr&&<section className="panel"><h2>Assign a shift</h2><form className="form-grid" onSubmit={e=>{const d=form(e);void submit('/workforce/shift-assignments',{employeeId:Number(d.get('employeeId')),shiftId:Number(d.get('shiftId')),date:d.get('date')},'Shift assigned.');}}>
          <label>Employee record ID<input type="number" name="employeeId" min="1" required/></label><label>Shift<select name="shiftId" required>{(shifts.data?.data??[]).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Work day<input type="date" name="date" required/></label><button className="primary" disabled={busy}>Assign shift</button></form></section>}
        <section className="panel"><h2>Schedule</h2><label>Week starting<input type="date" value={shiftWeek} onChange={event=>setShiftWeek(event.target.value)}/></label><Table headers={['Employee','Shift','Work day','Starts','Ends']} rows={(assignments.data?.data??[]).map(x=>[x.name,x.shift,x.work_day,time(x.starts_at),time(x.ends_at)])} empty="No shifts have been assigned."/></section>
      </>}
      {view==='Shifts'&&<ShiftHistory session={session} shifts={shifts.data?.data??[]} assignments={assignments.data?.data??[]} submit={submit} busy={busy}/>}
      {view==='Lifecycle'&&<>
        <section className="panel"><h2>Start a case</h2><form className="form-grid" onSubmit={e=>{const d=form(e);void submit('/lifecycle',{kind:d.get('kind'),effectiveDay:d.get('date'),...(d.get('kind')==='onboarding'&&{employeeId:Number(d.get('employeeId'))})},'Lifecycle case created.');}}>
          <label>Case type<select name="kind"><option value="offboarding">Offboarding</option>{hr&&<option value="onboarding">Onboarding</option>}</select></label>
          {hr&&<label>Employee record ID for onboarding<input type="number" name="employeeId" min="1"/></label>}<label>Effective date<input type="date" name="date" required/></label><button className="primary" disabled={busy}>Start case</button></form></section>
        {(lifecycle.data?.data??[]).map(x=><section className="panel" key={x.id}><div className="panel-head"><h2>{x.name} · {x.kind}</h2><Badge value={x.state}/></div><p className="muted">Effective {x.effective_day}</p>
          <ul>{x.tasks.map(t=><li key={t.id}>{t.label} · {t.completed?'Complete':'Open'} {hr&&x.state==='checklist'&&!t.completed&&<button disabled={busy} onClick={()=>submit('/lifecycle/'+x.id+'/action',{action:'complete-task',taskId:t.id},'Task completed.')}>Mark complete</button>}</li>)}</ul>
          {((hr&&['hr_pending','checklist'].includes(x.state)&&!(x.kind==='offboarding'&&x.employee_id===session.employeeId))||(session.role==='manager'&&x.manager_id===session.employeeId&&x.state==='manager_pending'))&&
            <button className="primary" disabled={busy} onClick={()=>submit('/lifecycle/'+x.id+'/action',{action:'advance'},'Case advanced.')}>Advance case</button>}
        </section>)}
        {lifecycle.data?.data.length===0&&<section className="panel empty">No lifecycle cases yet.</section>}
      </>}
      {(['Payroll','Documents','Performance','Analytics','Audit'] as View[]).includes(view)&&<RecordsPanel key={view} view={view as RecordView} session={session}/>}
    </main></div>;
}

export default function Workspace() {
  const [session,setSession]=useState<Session|null>(null);
  const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false}}}));
  return <QueryClientProvider client={client}>{session ? <Dashboard session={session} onLogout={()=>{client.clear();setSession(null);}}/> : <Login onLogin={setSession}/>}</QueryClientProvider>;
}

