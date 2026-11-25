-- ADR-062 G11-G13: contract-v2 (built, not switched on). A milestone lists its acceptance criteria, a
-- revision request names the criteria not met, and payment reminders have their own kinds.

-- 1 to 10 criteria, each a string of 1 to 300 characters; NULL on contract-v1 milestones.
CREATE FUNCTION job.valid_acceptance_criteria(c jsonb) RETURNS boolean AS $$
  SELECT jsonb_typeof(c) = 'array' AND jsonb_array_length(c) BETWEEN 1 AND 10
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c) e
      WHERE jsonb_typeof(e) <> 'string' OR char_length(e #>> '{}') NOT BETWEEN 1 AND 300)
$$ LANGUAGE sql IMMUTABLE;

ALTER TABLE job.contract_milestones ADD COLUMN acceptance_criteria JSONB
  CHECK (acceptance_criteria IS NULL OR job.valid_acceptance_criteria(acceptance_criteria));

-- D10 frozen milestones: the criteria the deliveries are judged by are frozen with the review rules.
CREATE OR REPLACE FUNCTION job.contract_milestones_frozen() RETURNS trigger AS $$
DECLARE s TEXT;
BEGIN
  SELECT status INTO s FROM job.contracts WHERE id = coalesce(NEW.contract_id, OLD.contract_id);
  IF s IS NULL OR s IN ('draft','sent') THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_OP <> 'UPDATE' OR NEW.contract_id <> OLD.contract_id OR NEW.seq <> OLD.seq
     OR NEW.review_days <> OLD.review_days OR NEW.max_revisions <> OLD.max_revisions
     OR NEW.acceptance_criteria IS DISTINCT FROM OLD.acceptance_criteria THEN
    RAISE EXCEPTION 'milestones of a % contract are frozen', s USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- The criteria a revision request names (1-based positions); NULL on contract-v1 and on acceptances.
ALTER TABLE job.delivery_reviews ADD COLUMN criteria_refs INT[]
  CHECK (criteria_refs IS NULL OR (decision = 'revision_requested'
    AND cardinality(criteria_refs) BETWEEN 1 AND 10 AND 1 <= ALL (criteria_refs) AND 10 >= ALL (criteria_refs)));

-- G13: payment_due_soon to the client 24h before payment_due_at; payment_overdue to both, twice.
ALTER TABLE job.contract_reminders DROP CONSTRAINT contract_reminders_kind_check;
ALTER TABLE job.contract_reminders ADD CONSTRAINT contract_reminders_kind_check CHECK (kind IN ('plan_missing',
  'start_due','start_overdue','start_final','milestone_due_soon','milestone_overdue','review_due_soon','review_overdue',
  'payment_due_soon','payment_overdue'));
