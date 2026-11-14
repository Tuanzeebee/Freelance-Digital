-- Push tokens (ADR-046). A token belongs to one account at a time: registering it again moves it.
CREATE TABLE notification.devices (
  token      TEXT PRIMARY KEY CHECK (length(token) BETWEEN 20 AND 4096),
  account_id UUID NOT NULL,
  platform   TEXT NOT NULL CHECK (platform IN ('android')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_devices_account ON notification.devices (account_id, updated_at DESC);
