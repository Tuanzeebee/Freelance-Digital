-- ADR-062 G15-G16 (25/11/2026): a payment record may carry a transfer screenshot instead of, or with, a
-- reference; the freelancer of a contract states where to be paid (bank + account, a bank QR image, or
-- both) so the client can transfer without typing. Prova still moves no money: these are statements.

-- Two contract file purposes, uploaded like delivery files (scan, real type, moderation for images):
-- payment_proof belongs to one milestone, payee_qr to the contract.
ALTER TABLE job.attachments DROP CONSTRAINT attachments_purpose_check,
  ADD CONSTRAINT attachments_purpose_check CHECK (purpose IN ('brief','nda','logo','delivery','payment_proof','payee_qr')),
  DROP CONSTRAINT attachments_delivery_target,
  ADD CONSTRAINT attachments_delivery_target CHECK (CASE
    WHEN purpose IN ('delivery','payment_proof') THEN contract_id IS NOT NULL AND milestone_seq IS NOT NULL
    WHEN purpose = 'payee_qr' THEN contract_id IS NOT NULL AND milestone_seq IS NULL
    ELSE contract_id IS NULL OR milestone_seq IS NULL END);

-- G15: an evidence row carries a reference, a proof image, or both; any other row neither. The 0026
-- declaration check (unnamed) required a reference: it is replaced without that, evidence covers it.
ALTER TABLE job.milestone_payments ADD COLUMN proof_id UUID UNIQUE REFERENCES job.attachments (id);
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO c FROM pg_constraint
    WHERE conrelid = 'job.milestone_payments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%kind <> ''declared''%' AND pg_get_constraintdef(oid) LIKE '%reference IS NOT NULL%';
  IF c IS NULL THEN RAISE EXCEPTION '0029: the 0026 declaration check was not found'; END IF;
  EXECUTE format('ALTER TABLE job.milestone_payments DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE job.milestone_payments ADD CONSTRAINT milestone_payments_declared CHECK (kind <> 'declared'
  OR (declaration_id IS NULL AND method IS NOT NULL AND paid_on IS NOT NULL AND amount_vnd IS NOT NULL AND reason IS NULL));
ALTER TABLE job.milestone_payments DROP CONSTRAINT milestone_payments_evidence,
  ADD CONSTRAINT milestone_payments_evidence CHECK (
  CASE WHEN kind = 'declared' OR (kind = 'confirmed' AND declaration_id IS NULL)
    THEN method IS NOT NULL AND (reference IS NOT NULL OR proof_id IS NOT NULL) AND paid_on IS NOT NULL AND amount_vnd IS NOT NULL
    ELSE method IS NULL AND reference IS NULL AND proof_id IS NULL AND paid_on IS NULL AND amount_vnd IS NULL END);

-- G16: where the freelancer asks to be paid. Append-only: the newest row is current, older rows show what
-- the client was shown when (a changed account is evidence too).
CREATE TABLE job.contract_payees (
  id           UUID PRIMARY KEY,
  contract_id  UUID NOT NULL REFERENCES job.contracts (id),
  account_id   UUID NOT NULL,
  bank_bin     TEXT CHECK (bank_bin ~ '^[0-9]{6}$'),
  account_no   TEXT CHECK (account_no ~ '^[0-9A-Za-z]{4,19}$'),
  account_name TEXT CHECK (char_length(account_name) BETWEEN 1 AND 50),
  qr_id        UUID REFERENCES job.attachments (id),
  at           TIMESTAMPTZ NOT NULL,
  CHECK ((bank_bin IS NULL) = (account_no IS NULL) AND (bank_bin IS NULL) = (account_name IS NULL)),
  CHECK (bank_bin IS NOT NULL OR qr_id IS NOT NULL)
);
CREATE INDEX idx_contract_payees_contract_at ON job.contract_payees (contract_id, at);
CREATE INDEX idx_contract_payees_qr ON job.contract_payees (qr_id);

CREATE TRIGGER contract_payees_append_only BEFORE UPDATE OR DELETE ON job.contract_payees
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_payees_no_truncate BEFORE TRUNCATE ON job.contract_payees
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
