-- keep the messages (no hard delete): a file-only message gets a placeholder caption
UPDATE chat.messages SET body = '[attachment]' WHERE body = '';
ALTER TABLE chat.messages DROP CONSTRAINT messages_body_check,
 ADD CONSTRAINT messages_body_check CHECK (char_length(body) BETWEEN 1 AND 4000);
ALTER TABLE chat.messages DROP COLUMN IF EXISTS attachment_id;
DROP TABLE IF EXISTS chat.attachments;
