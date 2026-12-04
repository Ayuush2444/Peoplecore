'use client';

import { useQuery } from '@tanstack/react-query';
import { api,Badge,Table,type Session } from './ui';

type Correction={id:number;name:string;state:string;reason:string;requested_in:string;requested_out:string;employee_id:number;manager_id:number|null};

export default function AttendanceCorrections({session,punches,submit,busy}:{session:Session;
  punches:{id:number;employee_id:number;clock_in:string}[];
  submit:(route:string,body:unknown,message:string)=>Promise<void>;busy:boolean}) {
  const list=useQuery({queryKey:['attendance-corrections'],queryFn:()=>api<{data:Correction[]}>('/attendance-corrections',session.accessToken)});
  const own=punches.filter(record=>record.employee_id===session.employeeId);
  const format=(value:string)=>new Date(value).toLocaleString();
  return <section className="panel"><h2>Attendance corrections</h2>
    {list.isError&&<p role="alert" className="error">{list.error.message}</p>}
    {own.length>0&&<form className="form-grid" onSubmit={event=>{
      event.preventDefault();const data=new FormData(event.currentTarget);
      void submit('/attendance-corrections',{
        attendanceId:Number(data.get('attendanceId')),clockIn:new Date(String(data.get('in'))).toISOString(),
        clockOut:new Date(String(data.get('out'))).toISOString(),reason:data.get('reason'),
      },'Correction requested.');
    }}>
      <label>Work session<select name="attendanceId">{own.map(item=><option key={item.id} value={item.id}>{format(item.clock_in)}</option>)}</select></label>
      <label>Corrected clock-in<input name="in" type="datetime-local" required/></label>
      <label>Corrected clock-out<input name="out" type="datetime-local" required/></label>
      <label>Reason<input name="reason" minLength={2} maxLength={400} required/></label>
      <button className="primary" disabled={busy}>Request correction</button>
    </form>}
    <Table headers={['Employee','Proposed clock-in','Proposed clock-out','Reason','Status','Decision']} empty="No corrections requested."
      rows={(list.data?.data??[]).map(row=>{
        const canDecide=row.state==='pending'&&row.employee_id!==session.employeeId&&
          (['hr','admin'].includes(session.role)||session.role==='manager'&&row.manager_id===session.employeeId);
        return [row.name,format(row.requested_in),format(row.requested_out),row.reason,<Badge key={row.id} value={row.state}/>,
          <div className="actions" key={row.id}>{canDecide&&['approved','rejected'].map(decision=><button key={decision}
            disabled={busy} onClick={()=>submit('/attendance-corrections/'+row.id+'/decision',{decision},'Correction reviewed.')}>
            {decision==='approved'?'Approve':'Reject'}</button>)}</div>];
      })}/>
  </section>;
}

