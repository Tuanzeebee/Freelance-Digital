CREATE SCHEMA IF NOT EXISTS chat;
CREATE TABLE chat.conversations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 first_user UUID NOT NULL REFERENCES accounts(id),
 second_user UUID NOT NULL REFERENCES accounts(id),
 first_read BIGINT NOT NULL DEFAULT 0,
 second_read BIGINT NOT NULL DEFAULT 0,
 last_sequence BIGINT NOT NULL DEFAULT 0,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK (first_user < second_user), UNIQUE(first_user, second_user)
);
CREATE INDEX conversations_first ON chat.conversations(first_user, updated_at DESC);
CREATE INDEX conversations_second ON chat.conversations(second_user, updated_at DESC);
CREATE TABLE chat.messages (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 conversation_id UUID NOT NULL REFERENCES chat.conversations(id),
 sequence BIGINT NOT NULL,
 sender_id UUID NOT NULL REFERENCES accounts(id),
 client_id UUID NOT NULL,
 body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(conversation_id, sequence), UNIQUE(sender_id, client_id)
);
CREATE INDEX messages_sender ON chat.messages(sender_id);
