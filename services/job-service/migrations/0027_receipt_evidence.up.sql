-- ADR-062 G6 (rev. 24/11/2026): a freelancer recording a receipt the client never declared (confirmed,
-- declaration_id NULL) must state what arrived: method, reference, paid_on and the milestone amount, like
-- a declaration. A confirmation of a declaration still carries none of them (the declaration has them).
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO c FROM pg_constraint
    WHERE conrelid = 'job.milestone_payments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%method IS NULL%' AND pg_get_constraintdef(oid) LIKE '%note%';
  IF c IS NULL THEN RAISE EXCEPTION '0027: the 0026 evidence check was not found'; END IF;
  EXECUTE format('ALTER TABLE job.milestone_payments DROP CONSTRAINT %I', c);
END $$;
-- evidence rows carry all four fields, every other row none of them
ALTER TABLE job.milestone_payments ADD CONSTRAINT milestone_payments_evidence CHECK (
  CASE WHEN kind = 'declared' OR (kind = 'confirmed' AND declaration_id IS NULL)
    THEN method IS NOT NULL AND reference IS NOT NULL AND paid_on IS NOT NULL AND amount_vnd IS NOT NULL
    ELSE method IS NULL AND reference IS NULL AND paid_on IS NULL AND amount_vnd IS NULL END);
ALTER TABLE job.milestone_payments ADD CONSTRAINT milestone_payments_note CHECK (
  kind = 'declared' OR (kind = 'confirmed' AND declaration_id IS NULL) OR note = '');
