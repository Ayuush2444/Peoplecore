'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api,Table,type Session } from './ui';

export type DirectoryEmployee={id:number;name:string;code:string;department:string;department_id:number;designation:string;designation_id:number;status:string;email:string;manager_id:number|null;team_id:number|null;joined_on:string;exited_on:string|null};
type Catalog={id:number;name:string};
type OrgRow={id:number;name:string;manager_id:number|null;department:string;designation:string};

export default function DirectoryActions({session,selected,close,submit}:{session:Session;selected:DirectoryEmployee|null;close:()=>void;
  submit:(route:string,body:unknown,message:string,method?:'POST'|'PATCH')=>Promise<void>}) {
  const [creating,setCreating]=useState(false);
  const [showOrg,setShowOrg]=useState(false);
  const hr=['hr','admin'].includes(session.role);
  const departments=useQuery({queryKey:['department-list'],queryFn:()=>api<{data:Catalog[]}>('/departments',session.accessToken),enabled:hr});
  const roles=useQuery({queryKey:['designation-list'],queryFn:()=>api<{data:Catalog[]}>('/designations',session.accessToken),enabled:hr});
  const org=useQuery({queryKey:['org-chart'],queryFn:()=>api<{data:OrgRow[]}>('/organization',session.accessToken),enabled:showOrg});
  const history=useQuery({queryKey:['employee-history',selected?.id],queryFn:()=>api<{data:{id:string;changed_at:string;after_state:{status:string}}[]}>('/employees/'+selected?.id+'/history',session.accessToken),enabled:!!selected});
  const rows=org.data?.data??[];
  const chart=new Map<number|null,OrgRow[]>();
  const visible=new Set(rows.map(row=>row.id));
  for(const row of rows){
    const parent=row.manager_id!==null&&visible.has(row.manager_id)?row.manager_id:null;
    chart.set(parent,[...(chart.get(parent)??[]),row]);
  }
  function reports(manager:number|null,visited:Set<number>) {
    return (chart.get(manager)??[]).filter(row=>!visited.has(row.id)).map(row=><li key={row.id}>
      <strong>{row.name}</strong> <span className="muted">{row.designation} · {row.department}</span>
      <ul>{reports(row.id,new Set([...visited,row.id]))}</ul></li>);
  }
  return <>
    <div className="actions">{hr&&<button onClick={()=>{setCreating(!creating);close();}}>{creating?'Close form':'Add employee'}</button>}
      <button onClick={()=>setShowOrg(!showOrg)}>{showOrg?'Hide reporting structure':'View reporting structure'}</button></div>
    {showOrg&&<section className="panel"><h2>Reporting structure</h2>
      {org.isError&&<p role="alert">{org.error.message}</p>}
      {org.isPending&&<p role="status">Loading organization…</p>}
      <ul className="organization">{reports(null,new Set())}</ul></section>}
    {selected&&<section className="panel"><div className="panel-head"><h2>{selected.name}</h2><button onClick={close}>Close profile</button></div>
      <p>{selected.code} · {selected.email}</p><p>Joined {selected.joined_on.slice(0,10)}{selected.exited_on&&' · Exited '+selected.exited_on.slice(0,10)}</p>
      <h2>Employment history</h2><Table headers={['Date','Status after change']} rows={(history.data?.data??[]).map(h=>[new Date(h.changed_at).toLocaleString(),h.after_state.status])} empty="No employment changes recorded."/>
    </section>}
    {hr&&(creating||selected)&&<section className="panel"><h2>{selected?'Edit employee':'New employee'}</h2>
      <form className="form-grid" key={selected?.id??'new'} onSubmit={event=>{
        event.preventDefault();const f=new FormData(event.currentTarget);
        const base={name:f.get('name'),departmentId:Number(f.get('department')),designationId:Number(f.get('designation')),
          managerId:f.get('manager')?Number(f.get('manager')):null};
        if(selected)void submit('/employees/'+selected.id,{...base,teamId:selected.team_id},'Employee updated.','PATCH');
        else void submit('/employees',{...base,code:f.get('code'),email:f.get('email'),joinedOn:f.get('joined')},'Employee created.');
      }}>
        <label>Full name<input name="name" required defaultValue={selected?.name}/></label>
        {!selected&&<><label>Employee code<input name="code" required pattern="[A-Z0-9-]{2,24}"/></label>
          <label>Email<input type="email" name="email" required/></label><label>Joining date<input type="date" name="joined" required/></label></>}
        <label>Department<select name="department" defaultValue={selected?.department_id} required>{(departments.data?.data??[]).map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label>
        <label>Designation<select name="designation" defaultValue={selected?.designation_id} required>{(roles.data?.data??[]).map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label>
        <label>Manager record ID<input name="manager" type="number" min="1" defaultValue={selected?.manager_id??''}/></label>
        <button className="primary" disabled={!departments.data||!roles.data}>{selected?'Save changes':'Create employee'}</button>
      </form>
    </section>}
  </>;
}

