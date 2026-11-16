DELETE FROM portfolio_items WHERE kind = 'asset_registered';
ALTER TABLE portfolio_items DROP CONSTRAINT portfolio_items_kind_check;
ALTER TABLE portfolio_items ADD CONSTRAINT portfolio_items_kind_check
    CHECK (kind IN ('nft_owned','asset_sold','asset_listed'));
