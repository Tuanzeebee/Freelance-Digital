-- Freelance Digital — asset-service initial schema (ADR-001 §2.2 Pha 0, ADR-002 Bước 1).
--
-- Ghi chú thiết kế:
--   * content_hash là SHA-256 canonical của bundle (sort entries, bỏ metadata
--     zip) — UNIQUE để exact-dup check là O(1) và chặn race ở tầng DB.
--   * owner_id trỏ tới accounts.id nhưng KHÔNG khai báo FK: migration chạy
--     theo thứ tự alphabet của services/*/migrations nên asset-service chạy
--     trước user-service trên DB mới; ràng buộc sở hữu được enforce ở usecase.
--   * version/parent_hash phục vụ version-lineage (ADR-002 §2.2a) — thêm ngay
--     từ Bước 1 để tránh migration lần 2.

CREATE TABLE IF NOT EXISTS assets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        UUID         NOT NULL,
    content_hash    CHAR(64)     UNIQUE NOT NULL,
    cid             VARCHAR(100),
    title           VARCHAR(200),

    status          VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING','DETECTING','PASSED','REJECTED',
                                      'HOLD','REGISTERING','REGISTERED','FAILED')),

    version         INTEGER      NOT NULL DEFAULT 1,
    parent_hash     CHAR(64),

    size_bytes      BIGINT       NOT NULL DEFAULT 0,
    file_count      INTEGER      NOT NULL DEFAULT 0,

    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_assets_owner  ON assets(owner_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status)   WHERE deleted_at IS NULL;
