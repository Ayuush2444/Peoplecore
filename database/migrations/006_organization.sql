ALTER TABLE departments ADD COLUMN head_id integer REFERENCES employees;
CREATE TABLE teams (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  department_id integer NOT NULL REFERENCES departments,
  name text NOT NULL,
  UNIQUE(department_id,name), UNIQUE(id,department_id)
);
ALTER TABLE employees ADD COLUMN team_id integer;
ALTER TABLE employees ADD FOREIGN KEY(team_id,department_id) REFERENCES teams(id,department_id);
CREATE TABLE employee_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  changed_at timestamptz NOT NULL DEFAULT now(),
  before_state jsonb NOT NULL,
  after_state jsonb NOT NULL
);
CREATE INDEX employee_history_recent ON employee_history(employee_id,id DESC);
CREATE FUNCTION save_employment_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.department_id,OLD.designation_id,OLD.manager_id,OLD.team_id,OLD.status)
      IS DISTINCT FROM (NEW.department_id,NEW.designation_id,NEW.manager_id,NEW.team_id,NEW.status) THEN
    INSERT INTO employee_history(employee_id,before_state,after_state) VALUES (NEW.id,
      jsonb_build_object('department_id',OLD.department_id,'designation_id',OLD.designation_id,'manager_id',OLD.manager_id,'team_id',OLD.team_id,'status',OLD.status),
      jsonb_build_object('department_id',NEW.department_id,'designation_id',NEW.designation_id,'manager_id',NEW.manager_id,'team_id',NEW.team_id,'status',NEW.status));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER employment_history AFTER UPDATE ON employees FOR EACH ROW EXECUTE FUNCTION save_employment_change();
CREATE TABLE password_resets (
  id uuid PRIMARY KEY, account_id integer NOT NULL REFERENCES accounts,
  expires_at timestamptz NOT NULL, consumed_at timestamptz
);

