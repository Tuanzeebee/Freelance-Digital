-- Module 03 v2 (03_ASSET_MANAGEMENT.md §3, ADR-003): listing/commerce fields,
-- state-machine history, outbox, entitlements, stats.
--
-- Ghi chú:
--   * content_hash bỏ NOT NULL: bản DRAFT (Phase 3) chưa có hash cho tới khi
--     worker tính xong. UNIQUE vẫn giữ (nhiều NULL không đụng unique).
--   * Tiền: price_vnd BIGINT, price_avax_wei NUMERIC(78,0) — cấm float.
--   * Chỉ REGISTERED + đủ 2 giá mới được LISTED (CHECK ở DB, không chỉ ở code).
--   * View asset_rows là hình dạng đọc duy nhất cho sqlc (numeric → text).

ALTER TABLE assets ALTER COLUMN content_hash DROP NOT NULL;

ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_status_check;
ALTER TABLE assets ADD CONSTRAINT assets_status_check CHECK (status IN (
    'DRAFT','PENDING','DETECTING','PASSED','HOLD','REJECTED','FAILED',
    'UPLOAD_FAILED','REGISTERING','REGISTERED','ABANDONED'));

ALTER TABLE assets
    ADD COLUMN seller_wallet   VARCHAR(42),
    ADD COLUMN description     TEXT CHECK (char_length(description) <= 5000),
    ADD COLUMN category        VARCHAR(64),
    ADD COLUMN asset_type      VARCHAR(20)
        CHECK (asset_type IN ('source_code','template_web','mobile_app','workflow')),
    ADD COLUMN tags            TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN license         VARCHAR(20) NOT NULL DEFAULT 'personal'
        CHECK (license IN ('personal','commercial','extended')),
    ADD COLUMN price_vnd       BIGINT CHECK (price_vnd IS NULL OR price_vnd > 0),
    ADD COLUMN price_avax_wei  NUMERIC(78,0) CHECK (price_avax_wei IS NULL OR price_avax_wei > 0),
    ADD COLUMN sale_status     VARCHAR(16) NOT NULL DEFAULT 'DRAFT'
        CHECK (sale_status IN ('DRAFT','LISTED','PAUSED')),
    ADD COLUMN listed_at       TIMESTAMPTZ,
    ADD COLUMN status_reason   TEXT,
    ADD COLUMN staging_key     TEXT,
    ADD COLUMN original_key    TEXT,
    ADD COLUMN dek_encrypted   BYTEA,
    ADD COLUMN preview         JSONB,
    ADD COLUMN parent_asset_id UUID REFERENCES assets(id),
    ADD COLUMN attestation     JSONB,
    ADD CONSTRAINT assets_listed_requires_registered CHECK (
        sale_status <> 'LISTED'
        OR (status = 'REGISTERED' AND price_vnd IS NOT NULL AND price_avax_wei IS NOT NULL));

CREATE INDEX idx_assets_listed ON assets(listed_at DESC, id DESC)
    WHERE sale_status = 'LISTED' AND deleted_at IS NULL;
CREATE INDEX idx_assets_owner_created ON assets(owner_id, created_at DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_assets_tags ON assets USING GIN (tags);
CREATE INDEX idx_assets_parent ON assets(parent_asset_id)
    WHERE parent_asset_id IS NOT NULL;

CREATE TABLE asset_status_history (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id    UUID NOT NULL REFERENCES assets(id),
    from_status VARCHAR(20),
    to_status   VARCHAR(20) NOT NULL,
    cause       VARCHAR(40) NOT NULL,   -- user | worker | ai | chain | moderator | cron
    detail      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_asset_status_history_asset ON asset_status_history(asset_id, created_at);

CREATE TABLE asset_categories (
    slug        VARCHAR(64) PRIMARY KEY,
    name_vi     TEXT NOT NULL,
    name_en     TEXT NOT NULL,
    parent_slug VARCHAR(64) REFERENCES asset_categories(slug),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO asset_categories (slug, name_vi, name_en) VALUES
    ('web-app',             'Ứng dụng web',          'Web app'),
    ('dashboard-admin',     'Dashboard / Admin',     'Dashboard / Admin'),
    ('landing-page',        'Landing page',          'Landing page'),
    ('ecommerce',           'Thương mại điện tử',    'E-commerce'),
    ('mobile-app',          'Ứng dụng di động',      'Mobile app'),
    ('api-backend',         'API / Backend',         'API / Backend'),
    ('smart-contract',      'Smart contract',        'Smart contract'),
    ('automation-workflow', 'Workflow tự động hoá',  'Automation workflow'),
    ('ui-kit',              'UI kit / Component',    'UI kit / Component'),
    ('other',               'Khác',                  'Other');

CREATE TABLE upload_sessions (
    asset_id        UUID PRIMARY KEY REFERENCES assets(id),
    s3_upload_id    TEXT NOT NULL,
    object_key      TEXT NOT NULL,
    declared_size   BIGINT NOT NULL CHECK (declared_size > 0),
    declared_sha256 CHAR(64),
    expires_at      TIMESTAMPTZ NOT NULL,
    completed_at    TIMESTAMPTZ
);

-- Transactional outbox (mẫu user-service auth_outbox). exchange cho phép một
-- bảng phục vụ cả asset.events (pipeline) lẫn fdasmart.events (nghiệp vụ).
CREATE TABLE asset_outbox (
    id           UUID PRIMARY KEY,
    exchange     VARCHAR(40) NOT NULL,
    routing_key  VARCHAR(80) NOT NULL,
    payload      JSONB NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);
CREATE INDEX idx_asset_outbox_pending ON asset_outbox(created_at) WHERE published_at IS NULL;

CREATE TABLE processed_events (
    consumer     VARCHAR(40)  NOT NULL,
    event_id     VARCHAR(100) NOT NULL,
    processed_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (consumer, event_id)
);

CREATE TABLE entitlements (
    asset_id      UUID NOT NULL REFERENCES assets(id),
    account_id    UUID NOT NULL,
    order_id      UUID NOT NULL UNIQUE,
    asset_version INTEGER NOT NULL,
    granted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (asset_id, account_id, order_id)
);
CREATE INDEX idx_entitlements_account ON entitlements(account_id);

CREATE TABLE asset_download_audit (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id   UUID NOT NULL REFERENCES assets(id),
    account_id UUID NOT NULL,
    reason     VARCHAR(20) NOT NULL,  -- owner | entitlement
    ip         INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE asset_stats_daily (
    asset_id       UUID NOT NULL REFERENCES assets(id),
    day            DATE NOT NULL,
    views          INTEGER NOT NULL DEFAULT 0,
    unique_viewers INTEGER NOT NULL DEFAULT 0,
    preview_clicks INTEGER NOT NULL DEFAULT 0,
    buy_clicks     INTEGER NOT NULL DEFAULT 0,
    sales          INTEGER NOT NULL DEFAULT 0,
    revenue_vnd    BIGINT NOT NULL DEFAULT 0,
    revenue_wei    NUMERIC(78,0) NOT NULL DEFAULT 0,
    PRIMARY KEY (asset_id, day)
);

-- Read shape for sqlc: numeric → text so money never passes through float.
CREATE VIEW asset_rows AS
SELECT
    id, owner_id, content_hash, cid, title, status, version, parent_hash,
    size_bytes, file_count, created_at, updated_at, deleted_at,
    detection_verdict, detection_level, detection_report,
    tx_hash, onchain_asset_id, registered_at,
    seller_wallet, description, category, asset_type, tags, license,
    price_vnd, price_avax_wei::text AS price_avax_wei,
    sale_status, listed_at, status_reason, staging_key, original_key,
    dek_encrypted, preview, parent_asset_id, attestation
FROM assets;
