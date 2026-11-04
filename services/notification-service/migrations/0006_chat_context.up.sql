-- ADR-034: a message may be about one shared asset, order, job or contract between the pair.
-- The reference is validated by the usecase at send time; there is no FK because the rows live in
-- other services' schemas (read-only shared database, see ADR-021/034).
ALTER TABLE chat.messages
 ADD COLUMN context_kind TEXT CHECK (context_kind IN ('asset','order','job','contract')),
 ADD COLUMN context_id UUID,
 ADD CONSTRAINT messages_context_pair CHECK ((context_kind IS NULL) = (context_id IS NULL));
CREATE INDEX messages_context ON chat.messages(conversation_id, context_kind, context_id, sequence DESC)
 WHERE context_id IS NOT NULL;
-- Per-participant archive; any new message moves the conversation back to both inboxes.
ALTER TABLE chat.conversations
 ADD COLUMN first_archived_at TIMESTAMPTZ,
 ADD COLUMN second_archived_at TIMESTAMPTZ;
