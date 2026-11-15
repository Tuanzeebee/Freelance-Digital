-- Fails while account-less mismatch rows exist: reconcile them first, never drop them silently.
ALTER TABLE billing.subscription_transactions ALTER COLUMN account_id SET NOT NULL;
