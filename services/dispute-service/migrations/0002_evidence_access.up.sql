-- Phase 2 (dispute-1): evidence upload/view.
--   * filename: tên hiển thị (đã làm sạch); visibility_reason: D5 — staff_only phải có lý do.
--   * evidence_access: mọi lần xem nội dung evidence được ghi lại (DoD §15), append-only.

ALTER TABLE dispute.evidence ADD COLUMN filename TEXT CHECK (char_length(filename) <= 200);
ALTER TABLE dispute.evidence ADD COLUMN visibility_reason TEXT;
ALTER TABLE dispute.evidence ADD CONSTRAINT evidence_staff_only_reason
    CHECK (visibility = 'parties_and_staff' OR char_length(visibility_reason) >= 10);
CREATE INDEX idx_evidence_party ON dispute.evidence(case_id, party);

CREATE TABLE dispute.evidence_access (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evidence_id UUID NOT NULL REFERENCES dispute.evidence(id),
    case_id     UUID NOT NULL REFERENCES dispute.cases(id),
    account_id  UUID NOT NULL,
    role        TEXT NOT NULL CHECK (role IN ('buyer','seller','reporter','moderator','admin')),
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_evidence_access_evidence ON dispute.evidence_access(evidence_id, accessed_at);
CREATE INDEX idx_evidence_access_case ON dispute.evidence_access(case_id);
CREATE TRIGGER evidence_access_append_only BEFORE UPDATE OR DELETE ON dispute.evidence_access
    FOR EACH ROW EXECUTE FUNCTION dispute.forbid_mutation();
