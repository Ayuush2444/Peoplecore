'use client';

import { useQuery } from '@tanstack/react-query';
import { api,Badge,Table,type Session } from './ui';

type SlipRef={run_id:number;employee_id:number;employee_name:string;start_day:string;end_day:string};
type Adjustment={id:number;original_run_id:number;employee_id:number;effective_on:string;kind:string;amount:string;reason:string;approved_by:number|null;applied_run_id:number|null};
const moneyPattern='[0-9]{1,14}([.][0-9]{1,2})?';

export default function PayrollSetup({session,slips,busy,post}:{session:Session;slips:SlipRef[];busy:boolean;
  post:(url:string,data:unknown,message:string)=>Promise<void>}) {
  const adjustments=useQuery({queryKey:['payroll-adjustments'],queryFn:()=>api<{data:Adjustment[]}>('/payroll/adjustments',session.accessToken)});
  return <>
    <section className="panel"><h2>Salary revision</h2>
      <form className="form-grid" onSubmit={event=>{
        event.preventDefault();const data=new FormData(event.currentTarget);
        const line=(field:string,label:string)=>data.get(field)?[{label,amount:String(data.get(field))}]:[];
        void post('/payroll/salary-revisions',{
          employeeId:Number(data.get('employee')),effectiveOn:data.get('effective'),
          components:{basic:data.get('basic'),allowances:line('housing','Housing'),bonuses:line('bonus','Bonus'),
            deductions:line('deduction','Configured deduction'),overtime_rate:data.get('overtime')||'0.00',tax_rate:data.get('tax')||'0'},
        },'Salary revision created.');
      }}>
        <label>Employee record ID<input name="employee" type="number" min={1} required/></label>
        <label>Effective date<input name="effective" type="date" required/></label>
        <label>Basic amount<input name="basic" inputMode="decimal" pattern={moneyPattern} required/></label>
        <label>Housing allowance<input name="housing" inputMode="decimal" pattern={moneyPattern}/></label>
        <label>Bonus<input name="bonus" inputMode="decimal" pattern={moneyPattern}/></label>
        <label>Deduction<input name="deduction" inputMode="decimal" pattern={moneyPattern}/></label>
        <label>Overtime rate<input name="overtime" inputMode="decimal" pattern={moneyPattern}/></label>
        <label>Demo tax rate (0–1)<input name="tax" type="number" min={0} max={1} step="0.000001"/></label>
        <button className="primary" disabled={busy}>Save revision</button>
      </form>
    </section>
    <section className="panel"><h2>Payroll corrections</h2>
      {adjustments.isError&&<p role="alert" className="error">{adjustments.error.message}</p>}
      {slips.length>0&&<form className="form-grid" onSubmit={event=>{
        event.preventDefault();const data=new FormData(event.currentTarget);
        const [runId,employeeId]=String(data.get('source')).split(':').map(Number);
        void post('/payroll/adjustments',{runId,employeeId,effectiveOn:data.get('effective'),amount:data.get('amount'),
          reason:data.get('reason'),kind:data.get('kind')},'Correction entered.');
      }}>
        <label>Original payslip<select name="source">{slips.map(row=><option key={row.run_id+':'+row.employee_id}
          value={row.run_id+':'+row.employee_id}>{row.employee_name} · {row.start_day} to {row.end_day}</option>)}</select></label>
        <label>Effective date<input name="effective" type="date" required/></label>
        <label>Kind<select name="kind"><option value="earning">Additional earning</option><option value="deduction">Additional deduction</option></select></label>
        <label>Amount<input name="amount" inputMode="decimal" pattern={moneyPattern} required/></label>
        <label>Reason<input name="reason" minLength={2} maxLength={400} required/></label>
        <button className="primary" disabled={busy}>Record correction</button>
      </form>}
      <Table headers={['Source run','Employee ID','Effective','Kind','Amount','Status','Action']} empty="No payroll corrections recorded."
        rows={(adjustments.data?.data??[]).map(row=>[
          row.original_run_id,row.employee_id,row.effective_on,row.kind,row.amount,
          <Badge key={row.id} value={row.applied_run_id?'complete':row.approved_by?'approved':'pending'}/>,
          row.approved_by?'—':<button className="primary" key={row.id} disabled={busy}
            onClick={()=>post('/payroll/adjustments/'+row.id+'/approve',{},'Correction approved.')}>Approve correction</button>,
        ])}/>
    </section>
  </>;
}

