-- ADR-055: blocking and reporting, which Google Play requires of apps with user content.
CREATE TABLE chat.blocks (
  blocker_id UUID NOT NULL REFERENCES accounts(id),
  blocked_id UUID NOT NULL REFERENCES accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX chat_blocks_blocked_idx ON chat.blocks (blocked_id);

CREATE TABLE chat.safety_reports (
  id UUID PRIMARY KEY,
  reporter_id UUID NOT NULL REFERENCES accounts(id),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('user', 'message', 'job')),
  target_id TEXT NOT NULL,
  target_account_id UUID REFERENCES accounts(id),
  conversation_id UUID REFERENCES chat.conversations(id),
  -- Copied from the stored message when the report is made, never taken from the client.
  message_snapshot TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('harassment', 'spam', 'fraud', 'illegal', 'sexual', 'other')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (reporter_id, target_kind, target_id)
);
CREATE INDEX chat_safety_reports_created_idx ON chat.safety_reports (created_at DESC);
CREATE INDEX chat_safety_reports_reporter_idx ON chat.safety_reports (reporter_id, created_at DESC);
CREATE INDEX chat_safety_reports_target_account_idx ON chat.safety_reports (target_account_id);
CREATE INDEX chat_safety_reports_conversation_idx ON chat.safety_reports (conversation_id);

-- ADR-036: moderators read reports here. The schema and role belong to user-service 0017.
-- The reported message is needed to judge the report; no email or token is exposed.
CREATE SCHEMA IF NOT EXISTS admin_read;
CREATE OR REPLACE VIEW admin_read.safety_reports AS
SELECT id, reporter_id, target_kind, target_id, target_account_id, conversation_id,
       message_snapshot, reason, note, created_at
  FROM chat.safety_reports;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.safety_reports TO admin_reader;
  END IF;
END $$;
