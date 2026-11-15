-- Billing kinds are their routing keys, and billing.subscription.activated/expired have three
-- segments (ADR-048 §8): allow two or more dot-separated segments.
ALTER TABLE notification.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notification.notifications ADD CONSTRAINT notifications_kind_check CHECK (kind ~ '^[a-z_]+(\.[a-z_]+)+$');
