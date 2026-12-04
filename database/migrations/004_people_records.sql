CREATE TABLE employee_documents (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES employees,
  author_id integer NOT NULL REFERENCES accounts,
  name text NOT NULL,
  category text NOT NULL CHECK(category IN ('identity','employment','other')),
  media_type text NOT NULL CHECK(media_type IN ('application/pdf','image/png','image/jpeg')),
  content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 1048576),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_employee ON employee_documents(employee_id,id DESC);
CREATE TABLE review_cycles (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  starts date NOT NULL,
  ends date NOT NULL CHECK(ends >= starts)
);
CREATE TABLE reviews (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cycle_id integer NOT NULL REFERENCES review_cycles,
  employee_id integer NOT NULL REFERENCES employees,
  goal text NOT NULL,
  self_assessment text,
  feedback text,
  rating integer CHECK(rating BETWEEN 1 AND 5),
  state text NOT NULL DEFAULT 'self_assessment' CHECK(state IN ('self_assessment','manager_review','hr_review','complete')),
  UNIQUE(cycle_id,employee_id)
);
CREATE INDEX reviews_employee ON reviews(employee_id,id DESC);
CREATE TABLE attendance_corrections (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attendance_id integer NOT NULL REFERENCES attendance,
  requested_in timestamptz NOT NULL,
  requested_out timestamptz NOT NULL CHECK(requested_out >= requested_in),
  reason text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected'))
);
CREATE UNIQUE INDEX attendance_correction_pending ON attendance_corrections(attendance_id) WHERE state='pending';

