-- Module 06 Dispute & Violation (spec 06 §5, ADR-006).
--
-- Ghi chú:
--   * Schema riêng `dispute`; không FK sang bảng service khác (order/asset/account chỉ là UUID).
--   * Tiền: NUMERIC(78,0) + currency (VND | AVAX_WEI) snapshot từ event escrow (ADR-006 Q4).
--   * Split hoãn (Q5): không có buyer_amount, outcome chỉ favor_buyer | favor_seller cho dispute.
--   * case_events và decisions là append-only (trigger chặn UPDATE/DELETE). Sửa quyết định = quyết định mới.
--   * Bảng projection đơn (Q7) và enforcement_steps thêm ở migration của phase dùng tới.

CREATE SCHEMA IF NOT EXISTS dispute;

CREATE FUNCTION dispute.forbid_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END $$ LANGUAGE plpgsql;

-- Content/dispute policy đang áp dụng; mọi quyết định ghi policy_version (spec §11).
CREATE TABLE dispute.policy_versions (
    version        TEXT PRIMARY KEY,
    document_url   TEXT NOT NULL,
    document_hash  BYTEA NOT NULL,
    effective_from TIMESTAMPTZ NOT NULL
);
-- PLACEHOLDER: chưa có tài liệu content policy thật (spec §11, backlog ngoài code).
-- Bản này chỉ để quyết định có policy_version hợp lệ khi dev/test; phải thêm bản thật trước demo.
INSERT INTO dispute.policy_versions (version, document_url, document_hash, effective_from) VALUES
    ('v0-draft', 'urn:fdasmart:policy:v0-draft:missing', sha256('v0-draft'::bytea), '2026-09-30T00:00:00Z');

-- case_no hiển thị: DSP-2026-000123 / VIO-2026-000045.
CREATE SEQUENCE dispute.dsp_no_seq;
CREATE SEQUENCE dispute.vio_no_seq;

-- 1 "case" = 1 vụ việc, chung cho dispute và violation (state machine riêng theo kind).
CREATE TABLE dispute.cases (
    id             UUID PRIMARY KEY,
    case_no        TEXT NOT NULL UNIQUE,
    kind           TEXT NOT NULL CHECK (kind IN ('order_dispute','system_dispute','violation')),
    status         TEXT NOT NULL CHECK (status IN (
                       'AWAITING_SELLER','NEGOTIATING','ANALYZING','IN_REVIEW','AWAITING_APPROVAL',
                       'AWAITING_INFO','CONFIRMED','ENFORCED','REJECTED','WITHDRAWN',
                       'APPEAL_WINDOW','APPEALED','IN_APPEAL_REVIEW','CLOSED','FINAL')),
    order_id       UUID,
    asset_id       UUID NOT NULL,
    opener_id      UUID,                       -- NULL: system_dispute / violation mở từ report guest
    buyer_id       UUID,
    seller_id      UUID NOT NULL,
    category       TEXT NOT NULL CHECK (category IN (
                       'not_as_described','not_working','missing_files','corrupted_file','malware',
                       'license_issue','other',
                       'copyright','trademark','illegal_content','fraud')),
    currency       TEXT CHECK (currency IN ('VND','AVAX_WEI')),
    amount         NUMERIC(78,0) CHECK (amount > 0),
    assigned_to    UUID,
    assigned_at    TIMESTAMPTZ,
    sla_due_at     TIMESTAMPTZ,
    seller_silent  BOOLEAN NOT NULL DEFAULT FALSE,
    parent_case_id UUID REFERENCES dispute.cases(id),
    policy_version TEXT NOT NULL REFERENCES dispute.policy_versions(version),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- dispute gắn đơn và có tiền; violation gắn asset, không có tiền
    CHECK ((kind = 'violation') = (order_id IS NULL)),
    CHECK ((kind = 'violation') = (amount IS NULL)),
    CHECK ((amount IS NULL) = (currency IS NULL)),
    CHECK (kind = 'violation' OR buyer_id IS NOT NULL),
    CHECK (kind <> 'system_dispute' OR parent_case_id IS NOT NULL)
);
-- 1 đơn tối đa 1 dispute đang mở
CREATE UNIQUE INDEX one_open_dispute_per_order ON dispute.cases(order_id)
    WHERE kind IN ('order_dispute','system_dispute') AND status NOT IN ('CLOSED','FINAL','WITHDRAWN');
-- 1 asset tối đa 1 violation case đang mở (report sau gộp vào)
CREATE UNIQUE INDEX one_open_violation_per_asset ON dispute.cases(asset_id)
    WHERE kind = 'violation' AND status NOT IN ('REJECTED','CLOSED','FINAL');
CREATE INDEX idx_cases_queue ON dispute.cases(status, sla_due_at);
CREATE INDEX idx_cases_buyer ON dispute.cases(buyer_id);
CREATE INDEX idx_cases_seller ON dispute.cases(seller_id);
CREATE INDEX idx_cases_opener ON dispute.cases(opener_id);
CREATE INDEX idx_cases_parent ON dispute.cases(parent_case_id);

-- Nhiều report → 1 case. case_id NULL tới khi report guest xác minh email (ADR-006 state machine).
CREATE TABLE dispute.violation_reports (
    id                   UUID PRIMARY KEY,
    case_id              UUID REFERENCES dispute.cases(id),
    asset_id             UUID NOT NULL,
    reporter_id          UUID,
    reporter_email_hash  BYTEA,                -- guest: chỉ hash + bản mã hoá
    reporter_email_enc   BYTEA,
    email_verified_at    TIMESTAMPTZ,
    claim_type           TEXT NOT NULL CHECK (claim_type IN ('copyright','trademark','malware','illegal_content','fraud','other')),
    is_rights_holder     BOOLEAN NOT NULL,
    original_url         TEXT,
    original_evidence_id UUID,
    statement            TEXT NOT NULL CHECK (char_length(statement) BETWEEN 30 AND 5000),
    good_faith_ack       BOOLEAN NOT NULL CHECK (good_faith_ack),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (reporter_id IS NOT NULL OR (reporter_email_hash IS NOT NULL AND reporter_email_enc IS NOT NULL))
);
CREATE INDEX idx_reports_case ON dispute.violation_reports(case_id);
CREATE INDEX idx_reports_asset ON dispute.violation_reports(asset_id);
CREATE INDEX idx_reports_reporter ON dispute.violation_reports(reporter_id);
CREATE INDEX idx_reports_email ON dispute.violation_reports(reporter_email_hash);

CREATE TABLE dispute.evidence (
    id           UUID PRIMARY KEY,
    case_id      UUID NOT NULL REFERENCES dispute.cases(id),
    submitted_by UUID,
    party        TEXT NOT NULL CHECK (party IN ('buyer','seller','reporter','system','moderator')),
    kind         TEXT NOT NULL CHECK (kind IN ('file','screenshot','link','text','verifier_report','ai_report')),
    storage_key  TEXT,
    url          TEXT,
    text_body    TEXT,
    content_hash BYTEA NOT NULL,
    size_bytes   BIGINT CHECK (size_bytes >= 0),
    mime_type    TEXT,
    scan_status  TEXT NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending','clean','infected')),
    visibility   TEXT NOT NULL DEFAULT 'parties_and_staff' CHECK (visibility IN ('parties_and_staff','staff_only')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_evidence_case ON dispute.evidence(case_id);

-- Trao đổi 2 bên + moderator. offer: {type:'full_refund'} | {type:'fix', due_at} (không partial — Q5).
CREATE TABLE dispute.messages (
    id         UUID PRIMARY KEY,
    case_id    UUID NOT NULL REFERENCES dispute.cases(id),
    author_id  UUID NOT NULL,
    party      TEXT NOT NULL CHECK (party IN ('buyer','seller','reporter','moderator','admin')),
    body       TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    offer      JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_messages_case ON dispute.messages(case_id, created_at);

-- AI / verifier / rule engine. confidence chỉ để hiển thị, KHÔNG dùng để tự quyết (D1).
CREATE TABLE dispute.analyses (
    id             UUID PRIMARY KEY,
    case_id        UUID NOT NULL REFERENCES dispute.cases(id),
    source         TEXT NOT NULL CHECK (source IN ('ai','verifier','deterministic_rules')),
    model_version  TEXT,
    input_hash     BYTEA NOT NULL,
    recommendation TEXT CHECK (recommendation IN ('favor_buyer','favor_seller','confirm_violation','reject_violation','insufficient')),
    confidence     NUMERIC(4,3) CHECK (confidence BETWEEN 0 AND 1),
    findings       JSONB NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_analyses_case ON dispute.analyses(case_id);

CREATE TABLE dispute.decisions (
    id              UUID PRIMARY KEY,
    case_id         UUID NOT NULL REFERENCES dispute.cases(id),
    stage           TEXT NOT NULL CHECK (stage IN ('initial','appeal')),
    decided_by      UUID,
    decided_via     TEXT NOT NULL CHECK (decided_via IN ('agreement','deterministic_rule','moderator','admin','superadmin')),
    outcome         TEXT NOT NULL CHECK (outcome IN ('favor_buyer','favor_seller','confirm_violation','reject_violation')),
    rationale       TEXT NOT NULL CHECK (char_length(rationale) >= 50),
    rule_id         TEXT,
    ai_analysis_id  UUID REFERENCES dispute.analyses(id),
    ai_agreed       BOOLEAN,
    second_approver UUID,
    policy_version  TEXT NOT NULL REFERENCES dispute.policy_versions(version),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((decided_via IN ('agreement','deterministic_rule')) = (decided_by IS NULL)),
    CHECK ((decided_via = 'deterministic_rule') = (rule_id IS NOT NULL)),
    CHECK (second_approver IS NULL OR second_approver <> decided_by)
);
CREATE INDEX idx_decisions_case ON dispute.decisions(case_id);
CREATE INDEX idx_decisions_ai ON dispute.decisions(ai_analysis_id);
CREATE TRIGGER decisions_append_only BEFORE UPDATE OR DELETE ON dispute.decisions
    FOR EACH ROW EXECUTE FUNCTION dispute.forbid_mutation();

CREATE TABLE dispute.appeals (
    id               UUID PRIMARY KEY,
    case_id          UUID NOT NULL REFERENCES dispute.cases(id),
    appellant_id     UUID NOT NULL,
    party            TEXT NOT NULL CHECK (party IN ('buyer','seller')),
    reason           TEXT NOT NULL CHECK (char_length(reason) >= 100),
    new_evidence_ids UUID[] NOT NULL CHECK (cardinality(new_evidence_ids) >= 1),
    reviewer_id      UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (case_id, party)
);

CREATE TABLE dispute.strikes (
    id         UUID PRIMARY KEY,
    account_id UUID NOT NULL,
    subject    TEXT NOT NULL CHECK (subject IN ('seller_violation','seller_lost_dispute','reporter_bad_faith','buyer_abusive_dispute')),
    case_id    UUID NOT NULL REFERENCES dispute.cases(id),
    severity   SMALLINT NOT NULL CHECK (severity BETWEEN 1 AND 3),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (account_id, case_id, subject)      -- saga chạy lại không tạo strike trùng (test 22)
);
CREATE INDEX idx_strikes_account ON dispute.strikes(account_id, expires_at);
CREATE INDEX idx_strikes_case ON dispute.strikes(case_id);

-- Append-only, hash chain: event_hash = SHA-256(prev_hash || canonical_json) (spec §8).
CREATE TABLE dispute.case_events (
    id             UUID PRIMARY KEY,
    case_id        UUID NOT NULL REFERENCES dispute.cases(id),
    seq            INTEGER NOT NULL CHECK (seq > 0),
    from_status    TEXT,
    to_status      TEXT NOT NULL,
    action         TEXT NOT NULL,
    actor_role     TEXT NOT NULL CHECK (actor_role IN ('buyer','seller','reporter','moderator','admin','system')),
    actor_id       UUID,
    payload_hash   BYTEA,
    public_summary TEXT NOT NULL DEFAULT '',
    event_hash     BYTEA NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL,
    UNIQUE (case_id, seq)
);
CREATE TRIGGER case_events_append_only BEFORE UPDATE OR DELETE ON dispute.case_events
    FOR EACH ROW EXECUTE FUNCTION dispute.forbid_mutation();

-- Transactional outbox (như escrow). seq giữ thứ tự chèn.
CREATE TABLE dispute.outbox (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seq          BIGSERIAL NOT NULL,
    exchange     TEXT NOT NULL,
    routing_key  TEXT NOT NULL,
    payload      JSONB NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);
CREATE INDEX idx_dispute_outbox_pending ON dispute.outbox(seq) WHERE published_at IS NULL;

CREATE TABLE dispute.processed_messages (
    message_id   TEXT PRIMARY KEY,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
