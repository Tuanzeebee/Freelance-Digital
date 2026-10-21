-- Refuse while any row exists: the table is the only record of what a user was told and when they
-- read it. golang-migrate marks the version dirty before running this file, so after a refusal
-- fix it with `migrate force 1`; the schema and its rows are untouched.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM notification.notifications) THEN
    RAISE EXCEPTION 'refusing to roll back 0001_notifications: notifications exist';
  END IF;
END $$;

DROP TABLE IF EXISTS notification.notifications;
DROP FUNCTION IF EXISTS notification.guard_notifications();
DROP SCHEMA IF EXISTS notification;
