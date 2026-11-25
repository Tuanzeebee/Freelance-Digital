-- Refuse once contract-v2 data exists: criteria and refs are part of signed text and chained evidence.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.contract_milestones WHERE acceptance_criteria IS NOT NULL)
     OR EXISTS (SELECT 1 FROM job.delivery_reviews WHERE criteria_refs IS NOT NULL)
     OR EXISTS (SELECT 1 FROM job.contract_reminders WHERE kind IN ('payment_due_soon','payment_overdue')) THEN
    RAISE EXCEPTION 'refusing to roll back 0028_contract_v2: contract-v2 criteria, refs or payment reminders exist';
  END IF;
END $$;
ALTER TABLE job.contract_reminders DROP CONSTRAINT contract_reminders_kind_check;
ALTER TABLE job.contract_reminders ADD CONSTRAINT contract_reminders_kind_check CHECK (kind IN ('plan_missing',
  'start_due','start_overdue','start_final','milestone_due_soon','milestone_overdue','review_due_soon','review_overdue'));
ALTER TABLE job.delivery_reviews DROP COLUMN criteria_refs;
CREATE OR REPLACE FUNCTION job.contract_milestones_frozen() RETURNS trigger AS $$
DECLARE s TEXT;
BEGIN
  SELECT status INTO s FROM job.contracts WHERE id = coalesce(NEW.contract_id, OLD.contract_id);
  IF s IS NULL OR s IN ('draft','sent') THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_OP <> 'UPDATE' OR NEW.contract_id <> OLD.contract_id OR NEW.seq <> OLD.seq
     OR NEW.review_days <> OLD.review_days OR NEW.max_revisions <> OLD.max_revisions THEN
    RAISE EXCEPTION 'milestones of a % contract are frozen', s USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
ALTER TABLE job.contract_milestones DROP COLUMN acceptance_criteria;
DROP FUNCTION job.valid_acceptance_criteria(jsonb);
