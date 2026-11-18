-- ADR-054: a testnet price exists only where a sandbox seller typed one. Real
-- listings sell in VND alone, so listing no longer needs an AVAX price.
ALTER TABLE assets DROP CONSTRAINT assets_listed_requires_registered;
ALTER TABLE assets ADD CONSTRAINT assets_listed_requires_registered CHECK (
    sale_status <> 'LISTED' OR (status = 'REGISTERED' AND price_vnd IS NOT NULL));
ALTER TABLE asset_licenses ALTER COLUMN price_avax_wei DROP NOT NULL;
