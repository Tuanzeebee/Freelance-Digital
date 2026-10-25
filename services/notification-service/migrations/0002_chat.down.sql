DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM chat.messages LIMIT 1) THEN
  RAISE EXCEPTION 'chat contains messages; archive before rollback';
 END IF;
END $$;
DROP TABLE chat.messages;
DROP TABLE chat.conversations;
DROP SCHEMA chat;
