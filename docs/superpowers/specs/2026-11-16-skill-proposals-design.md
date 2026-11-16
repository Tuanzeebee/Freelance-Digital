# Đề xuất kỹ năng mới, admin duyệt

- **Ngày:** 16/11/2026
- **Trạng thái:** Chờ owner duyệt
- **Liên quan:** spec cấp hồ sơ (`2026-11-16-profile-levels-design.md`); user-service profile-5 (`PUT /profiles/me/skills`, danh mục `skills`); ADR-036 (admin chỉ đọc qua `admin_read`); KYC review (mẫu quyền + màn duyệt); ADR-042 (AI Matching).

## Mục tiêu

Freelancer có kỹ năng chưa có trong danh mục thì gõ tên và thêm được ngay vào hồ sơ, như cách làm ở form đăng job. Danh mục vẫn sạch: kỹ năng mới chờ admin duyệt, và AI Matching chỉ dùng kỹ năng đã duyệt.

**Đạt khi:**
- Ô tìm kỹ năng không có kết quả khớp thì có lựa chọn "Thêm kỹ năng mới: "X"".
- Kỹ năng mới hiện ngay trên hồ sơ của người đề xuất, kèm nhãn "Chờ duyệt".
- Admin duyệt, gộp vào kỹ năng có sẵn, hoặc từ chối.

**Ngoài phạm vi (đợt sau):** thông báo cho người đề xuất khi được duyệt hoặc từ chối; admin sửa và xoá kỹ năng đã có.

## 1. Dữ liệu (user-service, migration 0018)

Thêm cột vào `skills`:
- `status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','pending','rejected'))`
- `proposed_by UUID NULL REFERENCES accounts(id)`
- `proposed_at`, `reviewed_by`, `reviewed_at` (`TIMESTAMPTZ` / `UUID`, NULL được)
- Index `(status, proposed_at)` cho hàng chờ duyệt, và index `proposed_by`.

Các quy tắc:
- Kỹ năng đang có trở thành `approved`. Cột `is_active` giữ nguyên nghĩa: admin tắt một kỹ năng.
- **Chống trùng:** `slug` gấp từ tên (chữ thường, bỏ dấu, gộp khoảng trắng; `React.js` và `ReactJS` thành `reactjs`), và `slug` vẫn UNIQUE.
- **Gộp:** thêm `merged_into UUID NULL REFERENCES skills(id)`. Một đề xuất được gộp sẽ có `status = 'rejected'` và `merged_into` trỏ tới kỹ năng đích.
- View `admin_read.skill_proposals` (id, name, category, slug, proposed_by, proposed_at, số hồ sơ đang dùng) cấp quyền cho `admin_reader`, theo ADR-036.
- Seed quyền mới `SKILL_CATALOG_MANAGE_ALL` ("Duyệt danh mục kỹ năng") và gán cho role ADMIN/SUPER_ADMIN, giống `KYC_REVIEW_ALL`.

## 2. API

**`POST /profiles/me/skills/proposals`** `{name, category}`. Chỉ freelancer được gọi (`ErrFreelancerOnly`).
- Kiểm tra đầu vào:
  - `name`: 2–40 ký tự sau khi trim, chỉ gồm chữ, số, khoảng trắng và `+ # . - /`.
  - `category` phải là một nhóm đang có trong danh mục.
- Nếu slug trùng một kỹ năng `approved` thì trả về kỹ năng đó với `200`, không tạo mới.
- Nếu slug trùng một kỹ năng `pending` thì trả về đề xuất đó với `200`, để nhiều người dùng chung một đề xuất.
- Nếu không trùng thì tạo kỹ năng `pending` và trả `201`.
- **Giới hạn:** mỗi tài khoản có tối đa 5 đề xuất `pending`. Vượt thì trả `429` với mã `SKILL_PROPOSAL_LIMIT`. Endpoint cũng có rate limit như các endpoint public khác.
- Kết quả trả về `{id, name, category, status}`. Web thêm `id` đó vào bản nháp kỹ năng; lưu vẫn qua `PUT /profiles/me/skills` như hiện nay.

**Các endpoint đang có, sửa lại:**
- `PUT /profiles/me/skills`: nhận kỹ năng `approved` đang hoạt động, cộng với kỹ năng `pending` (của bất kỳ ai). Kỹ năng `rejected` thì báo `ErrSkillUnknown`.
- `GET /skills` (danh mục public): chỉ trả `approved`. Đề xuất không lộ ra cho người khác.
- `GET /profiles/me`: mỗi kỹ năng có thêm `status`. Hồ sơ public chỉ hiện kỹ năng `approved`.
- **Matching:** `/internal/profile-skills`, outbox `profile.skills_updated` và match card chỉ mang kỹ năng `approved`.
- **Cấp hồ sơ (D8):** kỹ năng `pending` vẫn tính là "có ít nhất 1 kỹ năng", để người dùng không bị chặn vì đang chờ duyệt.

**Admin, dưới quyền `SKILL_CATALOG_MANAGE_ALL`:**
- **Đọc** hàng chờ: admin query engine đọc qua `admin_read.skill_proposals`.
- **`POST /admin/skills/:id/review`** `{action: 'approve' | 'reject' | 'merge', merge_into?: uuid, name?: string, category?: string}`. Cả thao tác chạy trong một transaction.
  - `approve`: đặt `approved`, cho phép admin sửa lại tên hoặc nhóm trước khi duyệt. Phát event `profile.skills_updated` cho các hồ sơ đang dùng kỹ năng đó, để matching cập nhật.
  - `merge`: chuyển các dòng `profile_skills` sang kỹ năng đích (hồ sơ nào đã có kỹ năng đích thì bỏ dòng trùng), rồi đặt `rejected` và `merged_into`.
  - `reject`: xoá kỹ năng khỏi các hồ sơ đang dùng, rồi đặt `rejected`.
  - Sau mỗi thao tác: ghi audit log, và tính lại `profile.completeness` cho các hồ sơ bị ảnh hưởng.

## 3. Web

**`ProfileSkillsEditor`, dùng ở trang hồ sơ và ở dạng gọn trong modal:**
- Ô tìm có chữ mà không trùng khớp chính xác tên nào (đã gấp dấu) thì hiện nút "Thêm kỹ năng mới: "X"".
- Bấm vào thì hiện một hàng nhỏ để chọn nhóm (select, các nhóm lấy từ `lib/skillCategories`), rồi nút "Thêm".
- Đề xuất thành công thì kỹ năng được thêm vào danh sách đã chọn với nhãn "Chờ duyệt". Người dùng vẫn phải bấm "Lưu kỹ năng" như với kỹ năng có sẵn.
- **Lỗi:**
  - `429` thì báo "Bạn đang có 5 kỹ năng chờ duyệt. Chờ admin duyệt bớt rồi thêm tiếp."
  - Lỗi nhập liệu thì báo tại chỗ.
- Nếu tên trùng một kỹ năng đã duyệt thì server trả kỹ năng đó, và editor chọn luôn kỹ năng ấy, không có nhãn.

**Admin, tab mới "Kỹ năng chờ duyệt" trong `AdminWorkspaceView`, theo mẫu `KycReviewView`:**
- Bảng gồm tên, nhóm, người đề xuất, ngày đề xuất, số hồ sơ đang dùng.
- Mỗi dòng có 3 thao tác:
  - **Duyệt:** cho sửa tên và nhóm trước khi duyệt.
  - **Gộp vào:** chọn kỹ năng đích qua `SearchSelect` của danh mục đã duyệt.
  - **Từ chối:** có bước xác nhận.

## 4. Kiểm thử

- **Go usecase, ≥ 80%:**
  - Chuẩn hoá tên và slug.
  - Trùng với kỹ năng approved, trùng với đề xuất pending, tạo mới.
  - Giới hạn 5 đề xuất.
  - `SetSkills` nhận pending và từ chối rejected.
  - Matching bỏ kỹ năng pending.
  - Approve, merge (có hồ sơ đã có sẵn kỹ năng đích), reject, và việc tính lại completeness.
- **Integration handler + test DB:** chạy migration up/down; quyền `SKILL_CATALOG_MANAGE_ALL` (403 khi thiếu); view `admin_read`.
- **Vitest:**
  - Editor: hiện nút thêm mới, chọn nhóm, nhãn chờ duyệt, lỗi 429, trường hợp trùng kỹ năng đã duyệt.
  - Màn admin: duyệt, gộp, từ chối.
- **ADR mới 049**, ghi lại quyết định "danh mục có đề xuất, admin duyệt". Nó thay câu "users may only pick from it — no free text" trong migration 0005.
