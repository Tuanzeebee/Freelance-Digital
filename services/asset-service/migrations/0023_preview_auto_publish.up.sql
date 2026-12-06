-- Upload-form previews (2026-12-06, ADR-064 C3 note): the seller confirms publishing when turning
-- previews on, before the build exists. auto_publish keeps that confirmation on the preview; the
-- worker publishes it once READY (same rules as a manual publish: READY, current hash, P1 receipt)
-- and every publish clears it, so a later re-render or an unpublish is never undone.
ALTER TABLE asset_previews ADD COLUMN auto_publish BOOLEAN NOT NULL DEFAULT FALSE;
