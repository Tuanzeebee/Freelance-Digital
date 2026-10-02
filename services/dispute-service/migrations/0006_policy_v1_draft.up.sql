-- Module 06 Phase 9 (DoD §15): a policy_version that points at a written
-- document. Still a DRAFT, not legally reviewed (spec §11): replace with a new
-- version (new migration) before a public demo — never edit this row.
-- document_hash = SHA-256 of the file with LF line endings (as stored in git).
INSERT INTO dispute.policy_versions (version, document_url, document_hash, effective_from) VALUES
    ('v1-draft', 'repo:docs/policies/content-policy-v1-draft.md', decode('7935d99c87acc72e2ba4102c2a5729b28d68ef2c9145d5639744d4d504295e40', 'hex'), '2026-10-01T00:00:00Z');
