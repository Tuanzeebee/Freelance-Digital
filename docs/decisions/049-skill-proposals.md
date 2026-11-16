# ADR-049: Skill proposals with admin review

- **Status:** Proposed (16/11/2026)
- **Context:** spec `docs/superpowers/specs/2026-11-16-skill-proposals-design.md`; profile-5 (`PUT /profiles/me/skills`, the `skills` catalog); ADR-036 (`admin_read`); ADR-042 (AI Matching); ADR-048 D8 (profile complete)

## Context

Từ migration 0005, kỹ năng trên hồ sơ chỉ được chọn trong danh mục do admin quản lý, kèm ghi chú "users may only pick from it — no free text". Lý do: AI Matching ghép theo mã kỹ năng, và danh mục phải sạch, không có cảnh "ReactJS / React.js / react" là ba mục khác nhau.

Hệ quả là freelancer có kỹ năng chưa nằm trong danh mục thì không ghi được lên hồ sơ. Form đăng job đã cho gõ tự do, vì kỹ năng của job lưu dạng chữ. Owner muốn trình chọn kỹ năng trên hồ sơ cũng làm được như vậy.

## Decision

Kỹ năng mới vào danh mục dưới dạng **đề xuất chờ duyệt**. Quy định này thay ghi chú "no free text" của migration 0005.

- **Lưu trữ:** đề xuất là một dòng `skills` có cột `status`, với các giá trị `approved`, `pending` và `rejected` (migration 0018). Các dòng đang có đều là `approved`. `profile_skills` giữ nguyên một khoá ngoại.
- **Chống trùng:** `slug` là tên đã gấp (chữ thường, bỏ dấu, `đ` thành `d`, chỉ giữ `[a-z0-9+#]`) và vẫn UNIQUE.
  - Đề xuất trùng slug một kỹ năng đã duyệt sẽ dùng luôn kỹ năng đó.
  - Trùng một đề xuất đang chờ thì dùng chung đề xuất ấy.
  - Trùng một kỹ năng đã bị từ chối hoặc đã bị tắt thì bị từ chối (`SKILL_UNKNOWN`).
- **Ai thấy kỹ năng đang chờ:** chỉ chủ hồ sơ, kèm `status`. Danh mục public, hồ sơ người khác xem, thẻ hồ sơ, `/internal/profile-skills`, `profile.match_card` và `profile.skills_updated` chỉ mang kỹ năng đã duyệt.
- **Nhóm:** người đề xuất chọn một nhóm đang có, hoặc nhóm cố định `other` ("Khác") khi không nhóm nào hợp. Không cho tự gõ tên nhóm, để danh sách nhóm không bị lặp. Khi duyệt, admin có thể chuyển kỹ năng sang nhóm đúng hoặc giữ ở "Khác".
- **Cấp hồ sơ (D8):** kỹ năng đang chờ vẫn được tính, để người dùng không bị chặn vì phải chờ admin.
- **Giới hạn:** mỗi tài khoản có tối đa 5 đề xuất đang chờ (`429 SKILL_PROPOSAL_LIMIT`). Gateway giới hạn thêm 30 yêu cầu mỗi phút trên mỗi tài khoản.
- **Duyệt:** cần quyền RBAC `SKILL_CATALOG_MANAGE_ALL` (ADMIN, SUPER_ADMIN) và có ghi audit, theo cùng mẫu với KYC review.
  - **Duyệt:** được sửa tên và nhóm trước khi duyệt. Tên mới mà trùng slug một kỹ năng khác thì phải dùng Gộp.
  - **Gộp:** chuyển các hồ sơ đang dùng đề xuất sang kỹ năng đích. Hồ sơ nào đã có sẵn kỹ năng đích thì giữ dòng của nó. Đề xuất chuyển sang `rejected` và ghi `merged_into`.
  - **Từ chối:** gỡ kỹ năng khỏi các hồ sơ đang dùng.
  - Sau mỗi thao tác, mỗi hồ sơ bị ảnh hưởng phát lại `profile.skills_updated` và match card trong cùng transaction. `profile.completeness` chỉ phát khi trạng thái hoàn chỉnh thay đổi.
- **Đọc hàng chờ:** màn duyệt đọc qua `GET /admin/skills/proposals` của user-service, giống hàng chờ KYC. View `admin_read.skill_proposals` dành cho admin query engine.

## Consequences

- Danh mục lớn dần theo nhu cầu thật mà vẫn qua tay admin. AI Matching không bị nhiễu bởi tên chưa duyệt.
- Một kỹ năng bị từ chối thì không đề xuất lại được dưới cùng slug. Muốn mở lại, admin phải xử lý trực tiếp trong DB.
- **Chưa làm:**
  - Thông báo cho người đề xuất khi được duyệt hoặc bị từ chối.
  - Admin sửa hoặc xoá kỹ năng đã duyệt.
  - Màn duyệt trên mobile.
