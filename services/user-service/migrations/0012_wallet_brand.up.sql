-- wallet_type is the wallet software that holds the address (display metadata,
-- ADR-028). SIWE always wrote the column default 'metamask', so those rows say
-- nothing; clear them and let the next login, link or client sync fill them.
ALTER TABLE account_wallets ALTER COLUMN wallet_type DROP DEFAULT;
UPDATE account_wallets SET wallet_type = NULL WHERE wallet_type IS DISTINCT FROM 'embedded';
ALTER TABLE account_wallets ADD CONSTRAINT account_wallets_wallet_type_check
    CHECK (wallet_type IN ('metamask', 'okx', 'core', 'embedded'));
