'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api,Table,type Session } from './ui';

type History={id:string;name:string;work_day:string;old_shift:string;new_shift:string;changed_at:string};
type Summary={id:number;name:string;scheduled:number;attended:number;missing_clock_ins:number;missing_clock_outs:number;late:number;holiday_assignments:number};

export function AttendanceSummary({session}:{session:Session}) {
  const now=new Date();
  const [range,setRange]=useState({start:new Date(now.getTime()-13*86400000).toISOString().slice(0,10),end:now.toISOString().slice(0,10)});
  const report=useQuery({queryKey:['attendance-summary',range],queryFn:()=>api<{data:Summary[]}>(
    '/attendance-summary?'+new URLSearchParams(range),session.accessToken)});
  return <section className="panel"><h2>Attendance summary</h2>
    <form className="form-grid" onSubmit={event=>{
      event.preventDefault();const data=new FormData(event.currentTarget);
      setRange({start:String(data.get('start')),end:String(data.get('end'))});
    }}>
      <label>Summary start<input name="start" type="date" defaultValue={range.start} required/></label>
      <label>Summary end<input name="end" type="date" defaultValue={range.end} required/></label>
      <button className="primary">Apply range</button>
    </form>
    {report.isError&&<p role="alert" className="error">{report.error.message}</p>}
    <Table headers={['Employee','Finished shifts','Attended','Missing clock-ins','Missing clock-outs','Late arrivals','Holiday shifts']}
      rows={(report.data?.data??[]).map(x=>[x.name,x.scheduled,x.attended,x.missing_clock_ins,x.missing_clock_outs,x.late,x.holiday_assignments])}
      empty="No finished schedules in this range."/>
  </section>;
}

export function ShiftHistory({session,shifts,assignments,busy,submit}:{session:Session;shifts:{id:number;name:string}[];
  assignments:{id:number;name:string;shift:string;work_day:string;starts_at:string}[];
  busy:boolean;submit:(route:string,body:unknown,message:string)=>Promise<void>}) {
  const history=useQuery({queryKey:['shift-history'],queryFn:()=>api<{data:History[]}>(
    '/workforce/shift-assignments/history',session.accessToken)});
  const hr=['hr','admin'].includes(session.role);
  const [enteredAt]=useState(()=>Date.now());
  const future=assignments.filter(item=>Date.parse(item.starts_at)>enteredAt);
  return <>
    {hr&&<section className="panel"><h2>Create shift template</h2>
      <form className="form-grid" onSubmit={event=>{
        event.preventDefault();const data=new FormData(event.currentTarget);
        void submit('/workforce/shifts',{name:data.get('name'),timezone:data.get('timezone'),
          begins:data.get('begins'),ends:data.get('ends')},'Shift template created.');
      }}>
        <label>Template name<input name="name" minLength={2} maxLength={60} required/></label>
        <label>IANA time zone<input name="timezone" defaultValue="Asia/Kolkata" required/></label>
        <label>Shift starts<input name="begins" type="time" required/></label>
        <label>Shift ends<input name="ends" type="time" required/></label>
        <button className="primary" disabled={busy}>Create shift</button>
      </form></section>}
    {hr&&future.length>0&&<section className="panel"><h2>Change future shift</h2>
      <form className="form-grid" onSubmit={event=>{
        event.preventDefault();const data=new FormData(event.currentTarget);
        void submit('/workforce/shift-assignments/'+data.get('assignment')+'/change',{shiftId:Number(data.get('shift'))},'Shift changed.');
      }}>
        <label>Assignment<select name="assignment">{future.map(item=><option key={item.id} value={item.id}>
          {item.name} · {item.shift} · {item.work_day}</option>)}</select></label>
        <label>Replacement<select name="shift">{shifts.map(shift=><option key={shift.id} value={shift.id}>{shift.name}</option>)}</select></label>
        <button className="primary" disabled={busy}>Change shift</button>
      </form></section>}
    <section className="panel"><h2>Shift history</h2>
      {history.isError&&<p role="alert" className="error">{history.error.message}</p>}
      <Table headers={['Employee','Work day','Original shift','Replacement','Changed at']} empty="No shift changes recorded."
        rows={(history.data?.data??[]).map(x=>[x.name,x.work_day,x.old_shift,x.new_shift,new Date(x.changed_at).toLocaleString()])}/>
    </section>
  </>;
}

