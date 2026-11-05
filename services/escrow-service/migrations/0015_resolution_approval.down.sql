-- Rolling back would drop who proposed and approved each resolution: refuse
-- once there is any (same rule as 0014 down). Recover with `migrate force 15`.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM escrow.provider_resolutions) THEN
        RAISE EXCEPTION '0015 down refused: escrow.provider_resolutions has rows';
    END IF;
END $$;
DROP VIEW IF EXISTS admin_read.provider_resolutions;
DROP TABLE IF EXISTS escrow.provider_resolutions;
DROP FUNCTION IF EXISTS escrow.provider_resolution_actors();
ALTER TABLE escrow.provider_commands
    DROP CONSTRAINT provider_cmd_resolution_complete,
    ADD COLUMN created_by UUID,
    ADD COLUMN resolution_reason TEXT CHECK (char_length(resolution_reason) BETWEEN 10 AND 500),
    ADD COLUMN resolution_ref TEXT CHECK (char_length(resolution_ref) BETWEEN 1 AND 128);
UPDATE escrow.provider_commands SET created_by = caused_by[cardinality(caused_by)] WHERE cardinality(caused_by) > 0;
ALTER TABLE escrow.provider_commands
    DROP COLUMN caused_by,
    ADD CONSTRAINT provider_cmd_resolver_differs CHECK (resolved_by IS NULL OR resolved_by IS DISTINCT FROM created_by),
    ADD CONSTRAINT provider_cmd_resolution_complete CHECK (
        (resolved_by IS NULL) = (resolved_at IS NULL)
        AND (resolved_by IS NULL) = (resolution_outcome IS NULL)
        AND (resolved_by IS NULL) = (resolution_reason IS NULL)
        AND (resolved_by IS NULL) = (resolution_ref IS NULL));
