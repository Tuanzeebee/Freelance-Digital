"""Decision router — bảng chính sách ADR-002 §2.2a (nguồn: LARGE_SCALE §1.1–1.2).

Maps (similarity level, owner relationship, exactness) to a registration
verdict. This is the ONLY place a detection outcome becomes an action;
the engine itself never decides (§13: is_suspect ≠ is_violation, và không
bao giờ "từ chối im lặng" — mọi verdict chặn đều kèm bằng chứng ở payload).

The exact-duplicate branches are enforced earlier by asset-service (Pha 0
content-hash gate) — they are encoded here too so the full policy table lives
and is tested in one place.
"""
from __future__ import annotations

from app.similarity.detection.project_score import rank

# Verdicts consumed by asset-service's state machine.
SELF_DUPLICATE = "SELF_DUPLICATE"    # chính chủ, exact — idempotent, không asset mới
REJECT = "REJECT"                    # khác chủ, exact — từ chối kèm bằng chứng
NEW_VERSION = "NEW_VERSION"          # chính chủ, very_high — đề nghị version-lineage
PENDING_REVIEW = "PENDING_REVIEW"    # khác chủ, very_high — không register, chờ xác minh
REGISTER_FLAGGED = "REGISTER_FLAGGED"  # vùng xám medium/high — đăng ký + gắn cờ 2 chiều
PASS = "PASS"                        # low/safe — nhiễu nền
NOT_COVERED = "NOT_COVERED"          # không so được file nào — không phải kết luận sạch (D-12)


def decide(level: str | None, same_owner: bool, files_compared: int, exact: bool = False) -> str:
    """Verdict for the strongest project match (None level = no match). `files_compared` has no
    default: a caller that does not know what was compared cannot get a PASS."""
    if exact:
        return SELF_DUPLICATE if same_owner else REJECT
    if files_compared <= 0:
        return NOT_COVERED
    if level is None or rank(level) <= rank("low"):
        return PASS
    if level == "very_high":
        return NEW_VERSION if same_owner else PENDING_REVIEW
    # medium / high
    return REGISTER_FLAGGED
