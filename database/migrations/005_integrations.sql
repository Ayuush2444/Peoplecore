CREATE TABLE integration_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  audit_id bigint NOT NULL UNIQUE REFERENCES audit_events,
  event text NOT NULL, entity_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  enqueued_at timestamptz, processed_at timestamptz, failed_at timestamptz,
  failure text, recovery_count integer NOT NULL DEFAULT 0
);
CREATE INDEX outbox_ready ON integration_outbox(id) WHERE processed_at IS NULL AND failed_at IS NULL;
CREATE TABLE integration_previews (
  outbox_id bigint NOT NULL REFERENCES integration_outbox,
  channel text NOT NULL CHECK(channel IN ('mock-email','mock-calendar')),
  subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(outbox_id,channel)
);
CREATE FUNCTION queue_integration_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.action IN ('onboarding_requested','leave_approved','shift_assigned','payroll_executed') THEN
    INSERT INTO integration_outbox(audit_id,event,entity_id) VALUES (NEW.id,NEW.action,NEW.entity_id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_integration AFTER INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION queue_integration_event();

