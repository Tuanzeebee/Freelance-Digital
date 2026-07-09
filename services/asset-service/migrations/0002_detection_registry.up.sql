-- ADR-002 Bước 4: kết quả detection + đăng ký on-chain trên bảng assets.
-- detection_report giữ evidence/summary (JSONB — bằng chứng nội bộ, không lên chain).

ALTER TABLE assets
    ADD COLUMN IF NOT EXISTS detection_verdict VARCHAR(20),
    ADD COLUMN IF NOT EXISTS detection_level   VARCHAR(16),
    ADD COLUMN IF NOT EXISTS detection_report  JSONB,
    ADD COLUMN IF NOT EXISTS tx_hash           VARCHAR(66),
    ADD COLUMN IF NOT EXISTS onchain_asset_id  VARCHAR(66),
    ADD COLUMN IF NOT EXISTS registered_at     TIMESTAMPTZ;
