CREATE TABLE departments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE designations (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE employees (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  department_id integer NOT NULL REFERENCES departments,
  designation_id integer NOT NULL REFERENCES designations,
  manager_id integer REFERENCES employees CHECK (manager_id <> id),
  joined_on date NOT NULL,
  exited_on date CHECK (exited_on >= joined_on),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('onboarding','active','exited')),
  CHECK ((status = 'exited') = (exited_on IS NOT NULL))
);

CREATE INDEX employees_manager_idx ON employees (manager_id);
CREATE INDEX employees_department_idx ON employees (department_id, id);

CREATE TABLE accounts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL UNIQUE REFERENCES employees,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('employee','manager','hr','payroll','admin')),
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  account_id integer NOT NULL REFERENCES accounts,
  refresh_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE INDEX sessions_account_idx ON sessions (account_id);

CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id integer REFERENCES accounts,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  request_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'
);

CREATE INDEX audit_events_occurred_idx ON audit_events (occurred_at DESC, id DESC);

