-- Module 03 v2 Phase 5: keyset indexes for marketplace sorts / filters.
-- Every list query is `sale_status = 'LISTED' AND deleted_at IS NULL`, so the
-- indexes are partial on exactly that predicate.
CREATE INDEX idx_assets_listed_price ON assets(price_vnd, id)
    WHERE sale_status = 'LISTED' AND deleted_at IS NULL;
CREATE INDEX idx_assets_listed_category ON assets(category, listed_at DESC, id DESC)
    WHERE sale_status = 'LISTED' AND deleted_at IS NULL;
