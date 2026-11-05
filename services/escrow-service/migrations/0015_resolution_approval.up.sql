-- ADR-038 D5 / O11 = A (docs/escrow/01_DESIGN.md §4.8): every resolution of a
-- stuck provider command takes two admins. One proposes, another approves.
-- Neither may be an admin who caused the command. A "not transferred" proposal
-- is approved only after a fresh Lookup answered "not found". A proposal
-- lapses after 24 hours. Reason and reference live in their own table, served
-- only through the admin endpoints and the admin_read audit view; the order
-- hash chain keeps hashes only.

-- 0014 stored a one-person resolution on the command; move nothing silently.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM escrow.provider_commands WHERE resolution_reason IS NOT NULL) THEN
        RAISE EXCEPTION '0015 refused: provider_commands holds one-person resolutions from 0014; review them first';
    END IF;
END $$;

-- The admins whose resolution caused a command (proposer and approver of the
-- "not transferred" resolution that preceded it); empty = made by the system.
ALTER TABLE escrow.provider_commands
    ADD COLUMN caused_by UUID[] NOT NULL DEFAULT '{}';
UPDATE escrow.provider_commands SET caused_by = ARRAY[created_by] WHERE created_by IS NOT NULL;
ALTER TABLE escrow.provider_commands
    DROP CONSTRAINT provider_cmd_resolution_complete,
    DROP CONSTRAINT provider_cmd_resolver_differs,
    DROP COLUMN created_by,
    DROP COLUMN resolution_reason,
    DROP COLUMN resolution_ref,
    ADD CONSTRAINT provider_cmd_resolution_complete CHECK (
        (resolved_by IS NULL) = (resolved_at IS NULL) AND (resolved_by IS NULL) = (resolution_outcome IS NULL));

CREATE TABLE escrow.provider_resolutions (
    id            UUID PRIMARY KEY,
    command_id    UUID NOT NULL REFERENCES escrow.provider_commands(command_id),
    outcome       TEXT NOT NULL CHECK (outcome IN ('succeeded', 'failed')),
    reason        TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
    transfer_ref  TEXT CHECK (char_length(transfer_ref) BETWEEN 1 AND 128),
    proposed_by   UUID NOT NULL,
    proposed_at   TIMESTAMPTZ NOT NULL,
    expires_at    TIMESTAMPTZ NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('PROPOSED', 'APPROVED', 'EXPIRED')),
    approved_by   UUID,
    approved_at   TIMESTAMPTZ,
    -- the latest Lookup run for this proposal, shown to the approver
    lookup_at     TIMESTAMPTZ,
    lookup_found  BOOLEAN,
    lookup_status TEXT CHECK (char_length(lookup_status) <= 32),
    CHECK (expires_at > proposed_at),
    CHECK (outcome <> 'succeeded' OR transfer_ref IS NOT NULL),            -- "paid" needs the bank reference
    CHECK (approved_by IS NULL OR approved_by <> proposed_by),               -- four eyes
    CHECK ((status = 'APPROVED') = (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CHECK (status <> 'APPROVED' OR approved_at <= expires_at),
    CHECK (status <> 'APPROVED' OR outcome <> 'failed'                      -- "not paid": provider said not found,
           OR (lookup_found = false AND lookup_at >= proposed_at AND lookup_at <= approved_at))
);
CREATE UNIQUE INDEX uq_provider_resolution_live ON escrow.provider_resolutions(command_id) WHERE status = 'PROPOSED';
CREATE INDEX idx_provider_resolution_command ON escrow.provider_resolutions(command_id);
REVOKE ALL ON escrow.provider_resolutions FROM PUBLIC;

-- Neither the proposer nor the approver may be an admin who caused the command.
CREATE FUNCTION escrow.provider_resolution_actors() RETURNS trigger AS $$
DECLARE
    caused UUID[];
BEGIN
    SELECT caused_by INTO caused FROM escrow.provider_commands WHERE command_id = NEW.command_id;
    IF NEW.proposed_by = ANY (caused) OR (NEW.approved_by IS NOT NULL AND NEW.approved_by = ANY (caused)) THEN
        RAISE EXCEPTION 'resolution by an admin who caused command %', NEW.command_id USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.command_id, NEW.outcome, NEW.reason, NEW.transfer_ref, NEW.proposed_by, NEW.proposed_at, NEW.expires_at)
        IS DISTINCT FROM (OLD.command_id, OLD.outcome, OLD.reason, OLD.transfer_ref, OLD.proposed_by, OLD.proposed_at, OLD.expires_at) THEN
        RAISE EXCEPTION 'a proposal is immutable once made' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status <> 'PROPOSED' THEN
        RAISE EXCEPTION 'resolution % is already %', OLD.id, OLD.status USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER provider_resolution_actors BEFORE INSERT OR UPDATE ON escrow.provider_resolutions
    FOR EACH ROW EXECUTE FUNCTION escrow.provider_resolution_actors();
CREATE TRIGGER provider_resolution_no_delete BEFORE DELETE ON escrow.provider_resolutions
    FOR EACH ROW EXECUTE FUNCTION escrow.forbid_mutation();

-- Audit view for Prova Admin (ADR-036): who proposed and approved what, why,
-- with which reference and which Lookup. No bank account, no payer data.
CREATE SCHEMA IF NOT EXISTS admin_read;
CREATE OR REPLACE VIEW admin_read.provider_resolutions AS
SELECT r.id, r.command_id, c.payout_id, p.order_id, p.currency, p.amount, r.outcome, r.reason, r.transfer_ref,
       r.proposed_by, r.proposed_at, r.expires_at, r.status, r.approved_by, r.approved_at,
       r.lookup_at, r.lookup_found, r.lookup_status
  FROM escrow.provider_resolutions r
  JOIN escrow.provider_commands c ON c.command_id = r.command_id
  JOIN escrow.payouts p ON p.id = c.payout_id;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.provider_resolutions TO admin_reader;
  END IF;
END $$;
