ALTER TABLE chat.conversations DROP COLUMN IF EXISTS second_archived_at, DROP COLUMN IF EXISTS first_archived_at;
DROP INDEX IF EXISTS chat.messages_context;
ALTER TABLE chat.messages DROP CONSTRAINT IF EXISTS messages_context_pair, DROP COLUMN IF EXISTS context_id, DROP COLUMN IF EXISTS context_kind;
