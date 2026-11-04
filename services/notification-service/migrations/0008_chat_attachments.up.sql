-- ADR-034 phase 2: files in chat. A row starts pending (presigned PUT to the staging bucket), is
-- inspected and virus-scanned, then becomes ready (copied to the private attachment bucket) or
-- rejected. A ready attachment is sent with exactly one message.
CREATE TABLE chat.attachments (
 id UUID PRIMARY KEY,
 conversation_id UUID NOT NULL REFERENCES chat.conversations(id),
 uploader_id UUID NOT NULL REFERENCES accounts(id),
 file_name TEXT NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
 size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
 sha256 BYTEA NOT NULL CHECK (octet_length(sha256) = 32),
 mime TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','rejected')),
 reject_reason TEXT NOT NULL DEFAULT '',
 storage_key TEXT NOT NULL UNIQUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 ready_at TIMESTAMPTZ
);
CREATE INDEX attachments_conversation ON chat.attachments(conversation_id, created_at DESC);
CREATE INDEX attachments_uploader ON chat.attachments(uploader_id, created_at DESC);
ALTER TABLE chat.messages ADD COLUMN attachment_id UUID UNIQUE REFERENCES chat.attachments(id);
-- A file may be sent without a caption.
ALTER TABLE chat.messages DROP CONSTRAINT messages_body_check,
 ADD CONSTRAINT messages_body_check CHECK (char_length(body) <= 4000 AND (char_length(body) >= 1 OR attachment_id IS NOT NULL));
