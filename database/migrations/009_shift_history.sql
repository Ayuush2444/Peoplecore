CREATE TABLE shift_assignment_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  assignment_id integer NOT NULL REFERENCES shift_assignments,
  old_shift_id integer NOT NULL REFERENCES shifts,
  new_shift_id integer NOT NULL REFERENCES shifts,
  old_start timestamptz NOT NULL,
  old_end timestamptz NOT NULL,
  new_start timestamptz NOT NULL,
  new_end timestamptz NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shift_history_assignment ON shift_assignment_history(assignment_id,id DESC);

