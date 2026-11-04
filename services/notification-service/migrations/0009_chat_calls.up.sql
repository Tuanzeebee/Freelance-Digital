-- ADR-034 phase 3: 1:1 voice/video calls. Media flows peer-to-peer (WebRTC, TURN relay when needed);
-- the server only relays signalling and keeps this record. Each finished call leaves one message.
CREATE TABLE chat.calls (
 id UUID PRIMARY KEY,
 conversation_id UUID NOT NULL REFERENCES chat.conversations(id),
 caller_id UUID NOT NULL REFERENCES accounts(id),
 callee_id UUID NOT NULL REFERENCES accounts(id),
 media TEXT NOT NULL CHECK (media IN ('audio','video')),
 status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','active','ended','missed','declined')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 answered_at TIMESTAMPTZ,
 ended_at TIMESTAMPTZ,
 CHECK (caller_id <> callee_id)
);
CREATE INDEX calls_conversation ON chat.calls(conversation_id, created_at DESC);
CREATE INDEX calls_open ON chat.calls(conversation_id) WHERE status IN ('ringing','active');
CREATE INDEX calls_caller ON chat.calls(caller_id);
CREATE INDEX calls_callee ON chat.calls(callee_id);
ALTER TABLE chat.messages ADD COLUMN call_id UUID UNIQUE REFERENCES chat.calls(id);
ALTER TABLE chat.messages DROP CONSTRAINT messages_body_check,
 ADD CONSTRAINT messages_body_check CHECK (char_length(body) <= 4000 AND (char_length(body) >= 1 OR attachment_id IS NOT NULL OR call_id IS NOT NULL));
CREATE INDEX idx_notifications_chat_call_unread ON notification.notifications(recipient_id,(data->>'conversation_id'))
 WHERE kind='chat.call_missed' AND read_at IS NULL;
