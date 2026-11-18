-- NOT VALID: rows written without an AVAX price stay, new ones need it again.
ALTER TABLE asset_licenses ADD CONSTRAINT asset_licenses_avax_required CHECK (price_avax_wei IS NOT NULL) NOT VALID;
ALTER TABLE assets DROP CONSTRAINT assets_listed_requires_registered;
ALTER TABLE assets ADD CONSTRAINT assets_listed_requires_registered CHECK (
    sale_status <> 'LISTED' OR (status = 'REGISTERED' AND price_vnd IS NOT NULL AND price_avax_wei IS NOT NULL)) NOT VALID;
