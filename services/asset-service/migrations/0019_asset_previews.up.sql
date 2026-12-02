-- PE-1 Part C (spec 2026-12-01 §5, §8; owner decisions D-17): watermarked previews rendered
-- from the sealed bundle. Every write of a render is fenced by `attempt`; FAILED and DISABLED
-- previews never change status again, so a stale worker cannot revive one.
CREATE TABLE asset_previews (
  id              UUID PRIMARY KEY,
  asset_id        UUID NOT NULL REFERENCES assets(id),
  content_hash    CHAR(64) NOT NULL,                 -- the input bundle
  bundle_version  INT NOT NULL CHECK (bundle_version >= 1),
  strategy        TEXT NOT NULL CHECK (strategy IN ('images','workflow')),
  status          TEXT NOT NULL CHECK (status IN ('SCANNING','SELECTING','QUEUED','RENDERING','MODERATING','READY','FAILED','DISABLED')),
  attempt         INT NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  error_code      TEXT NOT NULL DEFAULT '',
  error_detail    TEXT NOT NULL DEFAULT '' CHECK (char_length(error_detail) <= 2000),
  selection       TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(selection) <= 12),
  skipped         JSONB NOT NULL DEFAULT '{}',        -- files left out, by reason (not_image, too_large, ...)
  labels          TEXT NOT NULL DEFAULT 'names' CHECK (labels IN ('names','generic')),
  graph           TEXT,                              -- workflow review graph, exact bytes
  public_graph    TEXT,                              -- published graph, exact bytes
  output_hash     CHAR(64),
  preview_hash    CHAR(64),
  published       BOOLEAN NOT NULL DEFAULT FALSE,
  published_at    TIMESTAMPTZ,
  rendered_at     TIMESTAMPTZ,                       -- the last render finished
  source_sha256   CHAR(64),                          -- workflow: the selected JSON file
  source_size     BIGINT,
  purged_below    INT NOT NULL DEFAULT 1,            -- objects of attempts below this are deleted
  requested_by    UUID NOT NULL,
  disabled_by     UUID,
  disabled_at     TIMESTAMPTZ,
  disabled_reason TEXT NOT NULL DEFAULT '' CHECK (char_length(disabled_reason) <= 500),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (NOT published OR (status = 'READY' AND preview_hash IS NOT NULL)),
  CHECK ((status = 'DISABLED') = (disabled_at IS NOT NULL))
);
CREATE INDEX idx_asset_previews_asset ON asset_previews (asset_id);
CREATE INDEX idx_asset_previews_requested ON asset_previews (requested_by, created_at);
CREATE INDEX idx_asset_previews_open ON asset_previews (status, updated_at) WHERE status NOT IN ('FAILED','DISABLED','READY');
CREATE UNIQUE INDEX uq_asset_previews_live ON asset_previews (asset_id, strategy) WHERE status NOT IN ('FAILED','DISABLED');

CREATE FUNCTION asset_previews_terminal() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('FAILED','DISABLED') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'preview % is % and cannot change status', OLD.id, OLD.status USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER asset_previews_terminal BEFORE UPDATE ON asset_previews
  FOR EACH ROW EXECUTE FUNCTION asset_previews_terminal();

-- Owner-only candidate thumbnails (D-17 C-3); removed once the selection is confirmed.
CREATE TABLE preview_candidates (
  preview_id  UUID NOT NULL REFERENCES asset_previews(id) ON DELETE CASCADE,
  k           INT NOT NULL CHECK (k >= 0 AND k < 48),
  source_path TEXT NOT NULL CHECK (octet_length(source_path) BETWEEN 1 AND 1024),
  w           INT NOT NULL CHECK (w > 0),
  h           INT NOT NULL CHECK (h > 0),
  PRIMARY KEY (preview_id, k)
);

CREATE TABLE preview_pages (
  id            UUID PRIMARY KEY,
  preview_id    UUID NOT NULL REFERENCES asset_previews(id) ON DELETE CASCADE,
  attempt       INT NOT NULL,
  n             INT NOT NULL CHECK (n >= 1 AND n <= 12),
  source_path   TEXT NOT NULL CHECK (octet_length(source_path) BETWEEN 1 AND 1024),
  source_size   BIGINT NOT NULL CHECK (source_size >= 0),
  source_sha256 CHAR(64) NOT NULL,
  w             INT NOT NULL CHECK (w > 0),
  h             INT NOT NULL CHECK (h > 0),
  status        TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  requested_at  TIMESTAMPTZ NOT NULL,
  thumb_sha256  CHAR(64) NOT NULL,
  lg_sha256     CHAR(64) NOT NULL,
  UNIQUE (preview_id, attempt, n)
);

-- Who opened a preview (D-17 C-2): account or a random guest session id, and when. No IP, no
-- device data; rows older than 90 days are deleted by the sweep.
CREATE TABLE preview_views (
  id            UUID PRIMARY KEY,
  preview_id    UUID NOT NULL REFERENCES asset_previews(id) ON DELETE CASCADE,
  account_id    UUID,
  guest_session UUID,
  viewed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((account_id IS NULL) <> (guest_session IS NULL))
);
CREATE INDEX idx_preview_views_preview ON preview_views (preview_id);
CREATE INDEX idx_preview_views_viewed ON preview_views (viewed_at);
