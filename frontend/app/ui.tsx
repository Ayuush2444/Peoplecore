export type Session = { accessToken:string; refreshToken:string; role:string; employeeId:number };

export async function api<T>(route:string, token?:string, body?:unknown,method?:'POST'|'PATCH'):Promise<T> {
  const response = await fetch('/api/v1' + route,{
    method:body === undefined ? 'GET' : (method??'POST'),
    headers:{ ...(token && {Authorization:'Bearer '+token}), ...(body !== undefined && {'Content-Type':'application/json'}) },
    body:body === undefined ? undefined : JSON.stringify(body),
    cache:'no-store',
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? 'The request could not be completed.');
  return result;
}

export function Badge({ value }:{value:string}) {
  return <span className={'badge '+(['active','approved','complete'].includes(value) ? 'positive' : '')}>{value.replaceAll('_',' ')}</span>;
}
export function Table({ headers, rows, empty }:{headers:string[];rows:React.ReactNode[][];empty:string}) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return <div className="table-scroll"><table><thead><tr>{headers.map((label)=><th key={label}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
