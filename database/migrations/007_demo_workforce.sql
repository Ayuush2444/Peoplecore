WITH seed AS (
  SELECT n,
    (ARRAY['Drew','Sage','Noel','Emery','Kit','Sky','Lane','Quinn'])[1+((n-1)%8)] || ' ' ||
    (ARRAY['North','Brook','Grove'])[1+((n-1)/8)] AS name,
    (ARRAY['Operations','People','Finance'])[1+((n-1)%3)] AS department,
    (ARRAY['Coordinator','Lead','Specialist'])[1+((n-1)%3)] AS designation
  FROM generate_series(1,24) n
)
INSERT INTO employees(code,name,email,department_id,designation_id,joined_on)
SELECT 'SYN-'||lpad(n::text,3,'0'),s.name,'synthetic-'||n||'@peoplecore.test',
  d.id,t.id,(DATE '2026-01-01'+n*9)
FROM seed s JOIN departments d ON d.name=s.department JOIN designations t ON t.name=s.designation;

INSERT INTO salary_revisions(employee_id,effective_on,components)
SELECT id,joined_on,jsonb_build_object('basic',(3500+id*27)::text||'.00',
  'allowances',jsonb_build_array(jsonb_build_object('label','Housing','amount','475.00')),
  'overtime_rate','20.00','tax_rate','0.08')
FROM employees WHERE code LIKE 'SYN-%';

INSERT INTO leave_balances(employee_id,type_id,year,remaining)
SELECT e.id,t.id,y,20 FROM employees e CROSS JOIN leave_types t
CROSS JOIN generate_series(extract(year FROM current_date)::int,extract(year FROM current_date)::int+1) y
WHERE t.paid AND e.code LIKE 'SYN-%';

INSERT INTO holidays(day,name)
SELECT make_date(extract(year FROM current_date)::int,1,26),'Synthetic company holiday'
ON CONFLICT DO NOTHING;

INSERT INTO shift_assignments(employee_id,shift_id,work_day,starts_at,ends_at)
SELECT e.id,s.id,d.work_day,(d.work_day+s.begins) AT TIME ZONE s.timezone,
  ((d.work_day+CASE WHEN s.ends<s.begins THEN 1 ELSE 0 END)+s.ends) AT TIME ZONE s.timezone
FROM employees e CROSS JOIN shifts s CROSS JOIN LATERAL (
  SELECT (CURRENT_DATE-10-(e.id%3))::date AS work_day
) d WHERE e.code LIKE 'SYN-%' AND s.name='Operations day' AND d.work_day>=e.joined_on
ON CONFLICT DO NOTHING;

INSERT INTO attendance(employee_id,assignment_id,clock_in,clock_out)
SELECT a.employee_id,a.id,a.starts_at+make_interval(mins => CASE WHEN a.employee_id%4=0 THEN 12 ELSE 0 END),
  a.ends_at+make_interval(mins => CASE WHEN a.employee_id%3=0 THEN 45 ELSE 0 END)
FROM shift_assignments a JOIN employees e ON e.id=a.employee_id
WHERE e.code LIKE 'SYN-%' AND a.employee_id%7<>0
ON CONFLICT DO NOTHING;

INSERT INTO review_cycles(name,starts,ends)
VALUES ('Synthetic midyear review',DATE '2026-06-01',DATE '2026-07-31');
INSERT INTO reviews(cycle_id,employee_id,goal,self_assessment,feedback,rating,state)
SELECT c.id,e.id,'Complete onboarding capability review','Completed the planned exercises.',
  'Reviewed each exercise and verified the results.',4,'complete'
FROM employees e CROSS JOIN review_cycles c WHERE e.code='DEMO-EMPLOYEE' AND c.name='Synthetic midyear review';

