-- ADR-036: read-only views for Prova Admin. The schema and role are shared
-- (created by user-service 0017); this file only owns its own views and never
-- exposes secrets, confidential job content or private contact data (D4).
CREATE SCHEMA IF NOT EXISTS admin_read;

-- No payer wallet, chain reference or payout account (ADR-036 D4). currency
-- stays next to every amount: VND is real money, AVAX_WEI the Fuji demo (D7).
CREATE OR REPLACE VIEW admin_read.orders AS
SELECT id, order_code, buyer_id, seller_id, asset_id, payment_rail, currency, amount, platform_fee,
       seller_net, status, funded_at, completed_at, created_at
  FROM escrow.orders;

CREATE OR REPLACE VIEW admin_read.payouts AS
SELECT id, order_id, kind, seller_id, currency, amount, status, executed_at, created_at
  FROM escrow.payouts;

CREATE OR REPLACE VIEW admin_read.refunds AS
SELECT id, order_id, currency, amount, reason, status, executed_at, created_at
  FROM escrow.refunds;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.orders, admin_read.payouts, admin_read.refunds TO admin_reader;
  END IF;
END $$;
