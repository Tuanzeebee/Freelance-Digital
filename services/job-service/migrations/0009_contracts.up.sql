-- Wave 2 part A (spec 2026-10-21-dot2 §4, D1–D7). A contract hires the freelancer of one proposal.
-- contracts, contract_milestones and contract_parties hold the current terms; every version of the
-- text, every signature and every status change is an append-only row, the evidence. No money:
-- escrow is being redesigned (NĐ 52/2024), so milestones carry no payment state (D1).
CREATE TABLE job.contracts (
  id                  UUID PRIMARY KEY,
  job_id              UUID NOT NULL REFERENCES job.jobs(id),
  proposal_id         UUID NOT NULL REFERENCES job.proposals(id),
  client_id           UUID NOT NULL,
  freelancer_id       UUID NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('draft','sent','signed','declined','cancelled')),
  version             INT NOT NULL CHECK (version >= 1),
  template            TEXT NOT NULL,
  contract_hash       BYTEA NOT NULL CHECK (octet_length(contract_hash) = 32),
  rights_kind         TEXT NOT NULL CHECK (rights_kind IN ('assignment','exclusive_license','non_exclusive_license')),
  license_term_months INT CHECK (license_term_months BETWEEN 1 AND 120),
  territory           TEXT NOT NULL,
  field               TEXT NOT NULL DEFAULT '',
  portfolio           TEXT NOT NULL CHECK (portfolio IN ('none','after_days','allowed')),
  portfolio_days      INT CHECK (portfolio_days BETWEEN 1 AND 365),
  nda_version         INT,
  nda_hash            BYTEA CHECK (nda_hash IS NULL OR octet_length(nda_hash) = 32),
  decline_reason      TEXT NOT NULL DEFAULT '',
  cancel_reason       TEXT NOT NULL DEFAULT '',
  sent_at             TIMESTAMPTZ,
  signed_at           TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL,
  updated_at          TIMESTAMPTZ NOT NULL,
  CHECK (rights_kind = 'assignment' OR license_term_months IS NOT NULL),
  CHECK (portfolio <> 'after_days' OR portfolio_days IS NOT NULL)
);
-- one live contract per job (D2); the usecase maps the violation onto CONTRACT_EXISTS
CREATE UNIQUE INDEX uq_contracts_live_job ON job.contracts (job_id) WHERE status IN ('draft','sent','signed');
CREATE INDEX idx_contracts_job ON job.contracts (job_id, created_at DESC);
CREATE INDEX idx_contracts_proposal ON job.contracts (proposal_id);
CREATE INDEX idx_contracts_client ON job.contracts (client_id, created_at DESC);
CREATE INDEX idx_contracts_freelancer ON job.contracts (freelancer_id, created_at DESC);

-- Rewritten as a whole on every edit before signing (D3).
CREATE TABLE job.contract_milestones (
  id            UUID PRIMARY KEY,
  contract_id   UUID NOT NULL REFERENCES job.contracts(id),
  seq           INT NOT NULL CHECK (seq BETWEEN 1 AND 5),
  title         TEXT NOT NULL,
  amount_vnd    BIGINT NOT NULL CHECK (amount_vnd BETWEEN 100000 AND 2000000000),
  due_date      DATE NOT NULL,
  review_days   INT NOT NULL CHECK (review_days BETWEEN 3 AND 14),
  max_revisions INT NOT NULL CHECK (max_revisions BETWEEN 0 AND 3),
  UNIQUE (contract_id, seq)
);

-- Legal identity of each side (personal data: the two parties and moderators only, D6).
CREATE TABLE job.contract_parties (
  contract_id UUID NOT NULL REFERENCES job.contracts(id),
  role        TEXT NOT NULL CHECK (role IN ('client','freelancer')),
  account_id  UUID NOT NULL,
  legal_name  TEXT NOT NULL DEFAULT '',
  address     TEXT NOT NULL DEFAULT '',
  background  JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(background) = 'array'),
  updated_at  TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (contract_id, role)
);
CREATE INDEX idx_contract_parties_account ON job.contract_parties (account_id);

CREATE TABLE job.contract_versions (
  contract_id     UUID NOT NULL REFERENCES job.contracts(id),
  version         INT NOT NULL CHECK (version >= 1),
  terms           JSONB NOT NULL CHECK (jsonb_typeof(terms) = 'object'),
  doc_text        TEXT NOT NULL,
  contract_hash   BYTEA NOT NULL CHECK (octet_length(contract_hash) = 32),
  created_by_role TEXT NOT NULL CHECK (created_by_role IN ('client','freelancer','system')),
  created_at      TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (contract_id, version)
);

-- A signature belongs to one version and its hash (D3, D7). IP and user agent are evidence only.
CREATE TABLE job.contract_signatures (
  contract_id   UUID NOT NULL,
  version       INT NOT NULL,
  contract_hash BYTEA NOT NULL CHECK (octet_length(contract_hash) = 32),
  account_id    UUID NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('client','freelancer')),
  signed_at     TIMESTAMPTZ NOT NULL,
  ip            INET,
  user_agent    TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (contract_id, version, role),
  FOREIGN KEY (contract_id, version) REFERENCES job.contract_versions (contract_id, version)
);
CREATE INDEX idx_contract_signatures_account ON job.contract_signatures (account_id);

CREATE TABLE job.contract_status_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES job.contracts(id),
  from_status TEXT NOT NULL DEFAULT '',
  to_status   TEXT NOT NULL,
  actor_role  TEXT NOT NULL CHECK (actor_role IN ('client','freelancer','moderator','system')),
  reason      TEXT NOT NULL DEFAULT '',
  at          TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_contract_status_log_contract ON job.contract_status_log (contract_id, at);

CREATE TRIGGER contract_versions_append_only BEFORE UPDATE OR DELETE ON job.contract_versions
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_versions_no_truncate BEFORE TRUNCATE ON job.contract_versions
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_signatures_append_only BEFORE UPDATE OR DELETE ON job.contract_signatures
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_signatures_no_truncate BEFORE TRUNCATE ON job.contract_signatures
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_status_log_append_only BEFORE UPDATE OR DELETE ON job.contract_status_log
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_status_log_no_truncate BEFORE TRUNCATE ON job.contract_status_log
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
