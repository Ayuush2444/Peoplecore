CREATE TABLE salary_revisions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  effective_on date NOT NULL,
  components jsonb NOT NULL,
  UNIQUE(employee_id,effective_on)
);
CREATE TABLE payroll_runs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  start_day date NOT NULL,
  end_day date NOT NULL CHECK (end_day >= start_day),
  state text NOT NULL DEFAULT 'prepared' CHECK (state IN ('prepared','approved','executed')),
  prepared_by integer NOT NULL REFERENCES accounts,
  approved_by integer REFERENCES accounts,
  executed_at timestamptz,
  CHECK (approved_by IS NULL OR approved_by <> prepared_by),
  CHECK ((state='executed')=(executed_at IS NOT NULL)),
  CHECK ((state='prepared')=(approved_by IS NULL)),
  EXCLUDE USING gist (daterange(start_day,end_day,'[]') WITH &&)
);
CREATE TABLE payroll_items (
  run_id integer NOT NULL REFERENCES payroll_runs,
  employee_id integer NOT NULL REFERENCES employees,
  employee_name text NOT NULL,
  employee_code text NOT NULL,
  input jsonb NOT NULL,
  result jsonb,
  PRIMARY KEY(run_id,employee_id)
);
CREATE INDEX payroll_employee_items ON payroll_items(employee_id,run_id DESC);

INSERT INTO salary_revisions(employee_id,effective_on,components)
SELECT id,joined_on,jsonb_build_object('basic','4200.00','allowances',
  jsonb_build_array(jsonb_build_object('label','Housing','amount','700.00')),
  'overtime_rate','22.00','tax_rate','0.10')
FROM employees WHERE code LIKE 'DEMO-%';

