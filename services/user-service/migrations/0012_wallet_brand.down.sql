ALTER TABLE account_wallets DROP CONSTRAINT IF EXISTS account_wallets_wallet_type_check;
UPDATE account_wallets SET wallet_type = 'metamask' WHERE wallet_type IS NULL;
ALTER TABLE account_wallets ALTER COLUMN wallet_type SET DEFAULT 'metamask';
