-- Module 06 (ADR-006 Q8): dispute-service freezes an asset while a violation
-- report is reviewed (violation.frozen / violation.unfrozen). One freeze per
-- asset — dispute-service keeps one open violation case per asset.
-- was_listed: the freeze took it off sale, so lifting it puts it back; an
-- asset the seller had paused stays paused. The owner cannot relist while frozen.
CREATE TABLE asset_freezes (
    asset_id   UUID PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    case_id    UUID NOT NULL,
    was_listed BOOLEAN NOT NULL,
    frozen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
