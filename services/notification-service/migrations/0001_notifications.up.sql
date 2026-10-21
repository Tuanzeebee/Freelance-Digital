-- One row per (event, recipient). The text shown to the user is not stored (D5): the web renders
-- kind + data in the chosen language. source_event_id is the AMQP MessageId (the producer's outbox
-- row id), so a redelivered message hits the UNIQUE constraint instead of notifying twice.
CREATE SCHEMA IF NOT EXISTS notification;

CREATE TABLE notification.notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id    UUID NOT NULL,
  kind            TEXT NOT NULL CHECK (kind ~ '^[a-z_]+\.[a-z_]+$'),
  data            JSONB NOT NULL DEFAULT '{}',
  source_event_id TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at         TIMESTAMPTZ,
  UNIQUE (source_event_id, recipient_id)
);
-- keyset paging of one user's list, newest first
CREATE INDEX idx_notifications_recipient ON notification.notifications (recipient_id, created_at DESC, id DESC);
-- unread badge
CREATE INDEX idx_notifications_unread ON notification.notifications (recipient_id) WHERE read_at IS NULL;

-- D6: the table is the record of "notified at / read at". The only change allowed is read_at going
-- from NULL to a value, once, with every other column untouched. SQLSTATE 55000 for any other.
CREATE FUNCTION notification.guard_notifications() RETURNS trigger AS $$
BEGIN
  -- nested, not AND-ed: NEW and OLD are not both set for DELETE and TRUNCATE
  IF TG_OP = 'UPDATE' THEN
    IF OLD.read_at IS NULL AND NEW.read_at IS NOT NULL
       AND (NEW.id, NEW.recipient_id, NEW.kind, NEW.data, NEW.source_event_id, NEW.created_at)
           IS NOT DISTINCT FROM
           (OLD.id, OLD.recipient_id, OLD.kind, OLD.data, OLD.source_event_id, OLD.created_at) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION '% on % is not allowed: only read_at may be set, once', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '55000';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER notifications_guard_rows BEFORE UPDATE OR DELETE ON notification.notifications
  FOR EACH ROW EXECUTE FUNCTION notification.guard_notifications();
-- a row-level trigger does not fire on TRUNCATE
CREATE TRIGGER notifications_guard_truncate BEFORE TRUNCATE ON notification.notifications
  FOR EACH STATEMENT EXECUTE FUNCTION notification.guard_notifications();
