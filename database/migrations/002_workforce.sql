CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE leave_types (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  paid boolean NOT NULL
);
INSERT INTO leave_types(name, paid) VALUES ('Annual leave',true),('Unpaid leave',false);
CREATE TABLE holidays (day date PRIMARY KEY, name text NOT NULL);
CREATE TABLE leave_balances (
  employee_id integer REFERENCES employees,
  type_id integer REFERENCES leave_types,
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2200),
  remaining integer NOT NULL CHECK (remaining >= 0),
  PRIMARY KEY (employee_id,type_id,year)
);
CREATE TABLE leave_requests (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  type_id integer NOT NULL REFERENCES leave_types,
  start_day date NOT NULL,
  end_day date NOT NULL,
  days integer NOT NULL CHECK (days > 0),
  reason text NOT NULL,
  state text NOT NULL CHECK (state IN ('manager_pending','hr_pending','approved','rejected','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_day >= start_day AND extract(year FROM start_day)=extract(year FROM end_day)),
  EXCLUDE USING gist (employee_id WITH =, daterange(start_day,end_day,'[]') WITH &&)
    WHERE (state IN ('manager_pending','hr_pending','approved'))
);
CREATE INDEX leave_employee_recent ON leave_requests(employee_id,id DESC);
INSERT INTO leave_balances(employee_id,type_id,year,remaining)
SELECT e.id,t.id,y,20 FROM employees e CROSS JOIN leave_types t
CROSS JOIN generate_series(extract(year FROM current_date)::int,extract(year FROM current_date)::int+1) AS y
WHERE t.paid;

CREATE TABLE shifts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE, timezone text NOT NULL,
  begins time NOT NULL, ends time NOT NULL, CHECK (begins <> ends)
);
INSERT INTO shifts(name,timezone,begins,ends) VALUES
  ('Operations day','Asia/Kolkata','09:00','17:30'),
  ('Operations night','Asia/Kolkata','22:00','06:00');
CREATE TABLE shift_assignments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  shift_id integer NOT NULL REFERENCES shifts,
  work_day date NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  UNIQUE (employee_id,work_day),
  EXCLUDE USING gist (employee_id WITH =, tstzrange(starts_at,ends_at,'[)') WITH &&)
);
CREATE TABLE attendance (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  assignment_id integer UNIQUE REFERENCES shift_assignments,
  clock_in timestamptz NOT NULL DEFAULT now(),
  clock_out timestamptz CHECK (clock_out >= clock_in)
);
CREATE UNIQUE INDEX attendance_open ON attendance(employee_id) WHERE clock_out IS NULL;
CREATE INDEX attendance_recent ON attendance(employee_id,clock_in DESC);

CREATE TABLE lifecycle_cases (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  kind text NOT NULL CHECK (kind IN ('onboarding','offboarding')),
  state text NOT NULL CHECK (state IN ('manager_pending','hr_pending','checklist','complete')),
  effective_day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX lifecycle_open ON lifecycle_cases(employee_id,kind) WHERE state <> 'complete';
CREATE TABLE lifecycle_tasks (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id integer NOT NULL REFERENCES lifecycle_cases,
  label text NOT NULL, completed_at timestamptz,
  UNIQUE (case_id,label)
);

