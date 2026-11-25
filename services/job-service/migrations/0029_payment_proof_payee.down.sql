-- Refuses once a proof, a payee or a payment file exists: they are evidence.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.milestone_payments WHERE proof_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM job.contract_payees)
    OR EXISTS (SELECT 1 FROM job.attachments WHERE purpose IN ('payment_proof','payee_qr')) THEN
    RAISE EXCEPTION '0029 down: payment proofs or payees exist';
  END IF;
END $$;

DROP TABLE job.contract_payees;

ALTER TABLE job.milestone_payments DROP CONSTRAINT milestone_payments_evidence,
  ADD CONSTRAINT milestone_payments_evidence CHECK (
  CASE WHEN kind = 'declared' OR (kind = 'confirmed' AND declaration_id IS NULL)
    THEN method IS NOT NULL AND reference IS NOT NULL AND paid_on IS NOT NULL AND amount_vnd IS NOT NULL
    ELSE method IS NULL AND reference IS NULL AND paid_on IS NULL AND amount_vnd IS NULL END);
ALTER TABLE job.milestone_payments DROP CONSTRAINT milestone_payments_declared,
  ADD CONSTRAINT milestone_payments_check CHECK (kind <> 'declared' OR (declaration_id IS NULL AND method IS NOT NULL
    AND reference IS NOT NULL AND paid_on IS NOT NULL AND amount_vnd IS NOT NULL AND reason IS NULL));
ALTER TABLE job.milestone_payments DROP COLUMN proof_id;

ALTER TABLE job.attachments DROP CONSTRAINT attachments_delivery_target,
  ADD CONSTRAINT attachments_delivery_target CHECK ((purpose = 'delivery') = (contract_id IS NOT NULL AND milestone_seq IS NOT NULL)),
  DROP CONSTRAINT attachments_purpose_check,
  ADD CONSTRAINT attachments_purpose_check CHECK (purpose IN ('brief','nda','logo','delivery'));
