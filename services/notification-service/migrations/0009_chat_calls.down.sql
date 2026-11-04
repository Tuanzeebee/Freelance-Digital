DROP INDEX IF EXISTS notification.idx_notifications_chat_call_unread;
-- keep the messages (no hard delete): a call message gets a placeholder caption
UPDATE chat.messages SET body = '[call]' WHERE body = '' AND call_id IS NOT NULL;
ALTER TABLE chat.messages DROP CONSTRAINT messages_body_check,
 ADD CONSTRAINT messages_body_check CHECK (char_length(body) <= 4000 AND (char_length(body) >= 1 OR attachment_id IS NOT NULL));
ALTER TABLE chat.messages DROP COLUMN IF EXISTS call_id;
DROP TABLE IF EXISTS chat.calls;
