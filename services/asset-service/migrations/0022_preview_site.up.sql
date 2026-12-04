-- PE-2 Part B (ADR-065, D-23): interactive static-site previews. A site preview names one directory
-- of the sealed bundle holding an index.html (site_root, "/" or "dir/") and records the seller's
-- opt-in (consent_version, consent_at). The packaged file list (manifest) is kept in `graph`, its
-- hash in output_hash/preview_hash. `publication` moves on every publish and unpublish: session
-- labels carry it, so labels issued before stop working. preview_views gains the outcome of the
-- request (R-10) for the daily site-session quota.
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_strategy_check;
ALTER TABLE asset_previews ADD CONSTRAINT asset_previews_strategy_check CHECK (strategy IN ('images','workflow','pdf','office','site'));
ALTER TABLE asset_previews
  ADD COLUMN site_root TEXT CHECK (octet_length(site_root) BETWEEN 1 AND 1024),
  ADD COLUMN consent_version TEXT CHECK (octet_length(consent_version) BETWEEN 1 AND 32),
  ADD COLUMN consent_at TIMESTAMPTZ,
  ADD COLUMN publication INT NOT NULL DEFAULT 0 CHECK (publication >= 0),
  ADD CONSTRAINT asset_previews_site_consent CHECK (strategy <> 'site' OR (site_root IS NOT NULL AND consent_version IS NOT NULL AND consent_at IS NOT NULL));
ALTER TABLE preview_views
  ADD COLUMN outcome TEXT NOT NULL DEFAULT 'opened' CHECK (outcome IN ('opened','refused_quota','refused_flag'));
CREATE INDEX idx_preview_views_account ON preview_views (account_id, viewed_at) WHERE account_id IS NOT NULL;
