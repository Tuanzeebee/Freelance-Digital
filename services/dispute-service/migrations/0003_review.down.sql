DROP INDEX IF EXISTS dispute.idx_cases_assigned;
ALTER TABLE dispute.cases
    DROP CONSTRAINT IF EXISTS cases_proposal_complete,
    DROP COLUMN IF EXISTS seller_accepted_at,
    DROP COLUMN IF EXISTS buyer_accepted_at,
    DROP COLUMN IF EXISTS proposed_at,
    DROP COLUMN IF EXISTS proposed_by,
    DROP COLUMN IF EXISTS proposed_rationale,
    DROP COLUMN IF EXISTS proposed_outcome;
