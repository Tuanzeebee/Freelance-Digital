-- Phase 3 (dispute-3): hàng đợi moderator, four-eyes, appeal window.
--   * proposed_*: đề xuất quyết định chờ người duyệt thứ hai (D9). decisions là append-only nên
--     dòng decision chỉ được ghi khi đã duyệt (kèm second_approver); đề xuất bị bác thì xoá khỏi case.
--   * buyer/seller_accepted_at: cả hai bên chấp nhận quyết định → CLOSED sớm, không chờ hết window (D6).
--   * sla_due_at nay là hạn của bước hiện tại: phản hồi (72h), phân tích (30'), review, appeal window (7 ngày).

ALTER TABLE dispute.cases
    ADD COLUMN proposed_outcome   TEXT CHECK (proposed_outcome IN ('favor_buyer','favor_seller','confirm_violation','reject_violation')),
    ADD COLUMN proposed_rationale TEXT,
    ADD COLUMN proposed_by        UUID,
    ADD COLUMN proposed_at        TIMESTAMPTZ,
    ADD COLUMN buyer_accepted_at  TIMESTAMPTZ,
    ADD COLUMN seller_accepted_at TIMESTAMPTZ,
    ADD CONSTRAINT cases_proposal_complete CHECK (
        (proposed_outcome IS NULL) = (proposed_by IS NULL) AND
        (proposed_outcome IS NULL) = (proposed_at IS NULL) AND
        (proposed_outcome IS NULL OR char_length(proposed_rationale) >= 50));
CREATE INDEX idx_cases_assigned ON dispute.cases(assigned_to);
