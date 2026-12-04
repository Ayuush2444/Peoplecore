CREATE TABLE payroll_adjustments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  original_run_id integer NOT NULL,
  employee_id integer NOT NULL,
  effective_on date NOT NULL,
  kind text NOT NULL CHECK(kind IN ('earning','deduction')),
  amount numeric(16,2) NOT NULL CHECK(amount>0),
  reason text NOT NULL,
  entered_by integer NOT NULL REFERENCES accounts,
  approved_by integer REFERENCES accounts,
  applied_run_id integer REFERENCES payroll_runs,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(approved_by IS NULL OR approved_by<>entered_by),
  CHECK(applied_run_id IS NULL OR approved_by IS NOT NULL),
  FOREIGN KEY(original_run_id,employee_id) REFERENCES payroll_items(run_id,employee_id)
);
CREATE INDEX payroll_adjustments_pending ON payroll_adjustments(effective_on,employee_id,id)
  WHERE approved_by IS NOT NULL AND applied_run_id IS NULL;

