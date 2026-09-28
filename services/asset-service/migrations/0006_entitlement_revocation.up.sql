-- Module 05 Phase 5: a refund that undoes a purchase (escrow.refunded with
-- revokes_purchase) revokes the download right. The row is kept for audit.
ALTER TABLE entitlements ADD COLUMN revoked_at TIMESTAMPTZ;
