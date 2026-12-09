-- Previews can be re-created from the sealed bundle; objects under previews/ in asset-media are
-- then removed by hand (rollback = PREVIEW_ENABLED=false, not this file).
DROP TABLE preview_views;
DROP TABLE preview_pages;
DROP TABLE preview_candidates;
DROP TRIGGER asset_previews_terminal ON asset_previews;
DROP FUNCTION asset_previews_terminal();
DROP TABLE asset_previews;
