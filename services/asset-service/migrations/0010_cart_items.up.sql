-- Marketplace cart (ADR-047): what a buyer means to buy later. No price is
-- stored; GET /me/cart reads the current one from assets. A paid order drops
-- its row (GrantEntitlement). Rows are hard-deleted: soft delete is for
-- users and assets only.
CREATE TABLE cart_items (
    buyer_id  UUID        NOT NULL,
    asset_id  UUID        NOT NULL REFERENCES assets(id),
    added_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (buyer_id, asset_id)
);
CREATE INDEX idx_cart_items_asset ON cart_items(asset_id);
