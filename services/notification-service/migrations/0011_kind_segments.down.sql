-- NOT VALID: three-segment rows stored meanwhile stay; new ones are refused again.
ALTER TABLE notification.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notification.notifications ADD CONSTRAINT notifications_kind_check CHECK (kind ~ '^[a-z_]+\.[a-z_]+$') NOT VALID;
