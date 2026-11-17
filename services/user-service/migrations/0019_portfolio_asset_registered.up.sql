-- Profile portfolio: assets registered on chain (asset.registered from asset-service).
ALTER TABLE portfolio_items DROP CONSTRAINT portfolio_items_kind_check;
ALTER TABLE portfolio_items ADD CONSTRAINT portfolio_items_kind_check
    CHECK (kind IN ('nft_owned','asset_sold','asset_listed','asset_registered'));
