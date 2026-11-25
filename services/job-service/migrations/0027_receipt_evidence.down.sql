-- Refuse while a receipt with evidence exists: the 0026 check would reject it.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.milestone_payments WHERE kind = 'confirmed' AND declaration_id IS NULL) THEN
    RAISE EXCEPTION 'refusing to roll back 0027_receipt_evidence: receipts recorded by freelancers exist';
  END IF;
END $$;
ALTER TABLE job.milestone_payments DROP CONSTRAINT milestone_payments_evidence, DROP CONSTRAINT milestone_payments_note;
ALTER TABLE job.milestone_payments ADD CHECK (kind = 'declared' OR (method IS NULL AND reference IS NULL AND paid_on IS NULL AND amount_vnd IS NULL AND note = ''));
