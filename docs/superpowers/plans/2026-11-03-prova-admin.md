# Prova Admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner mặc định chạy Native, dừng sau mỗi Phần để duyệt) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin có khu "Prova Admin" dùng lại khung Prova Workspace để quản lý người dùng (xem job, đề xuất, hợp đồng, tài sản, đơn hàng, tranh chấp, KYC của từng người; khoá/mở khoá tài khoản), xem danh sách job/tài sản/đơn hàng/tranh chấp toàn hệ thống, và có dashboard truy vấn linh động: kéo thả hoặc bấm chọn trường để ra số liệu, biểu đồ, rồi lưu thành dashboard dùng chung.

**Architecture:** Mỗi service công bố **view chỉ đọc** cho dữ liệu của mình trong schema Postgres `admin_read`, bằng migration của chính service đó. View là hợp đồng dữ liệu cho admin: chỉ chứa cột an toàn, không có secret hay PII nhạy cảm. Một **query engine** trong user-service (đã có sẵn `RequirePermission("ADMIN_VIEW_ALL")` + audit) đọc danh mục cột từ `information_schema`, nhận một lô `QuerySpec` JSON (dataset, nhóm theo, đo lường, lọc, sắp xếp), dựng SQL tham số hoá từ whitelist, chạy mỗi query trong transaction `READ ONLY` với `SET LOCAL ROLE admin_reader`, `TimeZone = 'Asia/Ho_Chi_Minh'` và `statement_timeout 5s`. Mọi màn admin (danh sách, chi tiết user, dashboard) đều dùng chung một endpoint `POST /admin/query`. Web tách khung sidebar/sub-header của `DashboardView` thành `WorkspaceShell`, rồi dựng `AdminWorkspaceView` mới trên khung đó.

**Tech Stack:** Go 1.26 + Fiber v2, pgx v5, golang-migrate; Next.js 14 + TanStack Query v5, Tailwind v4, lucide-react, HTML5 Drag and Drop gốc, biểu đồ SVG tự vẽ; Vitest; E2E Python (`services/asset-service/test/e2e`).

**Spec:** yêu cầu owner 03/11/2026: "tạo UI Admin có thể tái sử dụng Prova Workspace thành Prova Admin … quản lý user xem được job, xem được tài sản đăng của user … Dashboard theo kiểu query linh động kéo thả hoặc pick thì sẽ ra được dữ liệu mong muốn". Review của owner 04/11/2026 (7 lỗi kỹ thuật + 5 điểm chốt + lặt vặt) đã gộp vào bản này. Quyết định D1–D12 ghi thành ADR-036 ở Task 1.

## Hiện trạng (đọc code 03/11, kiểm lại 04/11)

| Chỗ | Đang có | Thiếu |
|---|---|---|
| Vào admin | `ClientLayout` view `admin` khi `currentUser.role === 'admin'` (role UI suy từ `s.roles.includes('ADMIN')` ở `lib/session.ts:69`, bỏ sót `SUPER_ADMIN`), rồi render `DashboardView initialUserRole="admin"` → `AdminWorkspaceView` | Hai cách kiểm admin song song; admin không có sidebar như Workspace; khung sidebar nằm inline trong `DashboardView.tsx`, lặp 3 lần cùng một markup nút |
| `AdminWorkspaceView.tsx` (1324 dòng) | 4 tab AI Verify / Slash / Reject / Dispute + Users + KYC | Toàn bộ trừ KYC là **mock**: `executeSimulatedTx` sinh tx hash ngẫu nhiên |
| `UserManagementView.tsx` | Bảng user | **Mock** (mảng user cứng), và đang hiện cho **mọi người** ở mục "Quản lý User (Admin)" trong sidebar client/freelancer |
| `DisputeView.tsx` (1664 dòng) | Màn tranh chấp | Mock; dispute-service đã có route thật `/staff/*` nhưng chưa nối |
| `KycReviewView.tsx` | Duyệt KYC thật (`/admin/kyc`, quyền `KYC_REVIEW_ALL`) | — |
| user-service | `/admin/rbac/*` sau `RequirePermission("ADMIN_VIEW_ALL")` có audit; `GET /me` đã trả `roles` **và `permissions`**; repo `SetBanned` (chưa ai gọi) và `RevokeAllForAccount`; quyền `ADMIN_BAN_USER_ALL` đã seed; ban được kiểm ở `guardAccountLoginable` (`auth_usecase.go:193`, mọi đường cấp token) và `RBACUsecase.CheckPermission` (`rbac_usecase.go:179`) | Không có route ban/unban; `SetBanned` đặt `status = 'banned'` nên ban không bao giờ tự hết hạn; `ban_until` không được kiểm ở đâu; web session không giữ `permissions` |
| Service khác | job-service `/moderation/jobs` (job bị flag + đóng job), asset-service `/moderation/assets`, escrow-service `/admin/payouts|refunds|orders/*` | Không có danh sách toàn hệ thống, không có thống kê |
| DB | Một database `freelance` cho mọi service. Compose dev (`docker-compose.yml`) và prod (`docker-compose.prod.yml`) đều migrate mọi service bằng **một** `DATABASE_URL`, user-service chạy trước. Bảng ở `public` (user, asset) và schema `job.*`, `escrow.*`, `dispute.*`. Không có enum Postgres: mọi cột trạng thái là `TEXT + CHECK`. `job.jobs.visibility ∈ {'public','anonymous','nda'}` | — |
| Web deps | Không có thư viện biểu đồ, không có thư viện kéo thả | — |

## Quyết định

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Query engine đặt trong **user-service** (handler `admin_handler.go`, usecase `admin_query_usecase.go`), không tạo `admin-service` mới. Gateway đã chuyển `/admin/*` không khớp route nào về user-service (catch-all), chỉ thêm rate limit | Dùng lại `RequirePermission` + audit có sẵn; không thêm container (RAM, ADR-030), không thêm job CI |
| D2 | Dữ liệu cho admin đi qua **view trong schema `admin_read`**, mỗi service tự định nghĩa view của bảng mình trong migration của mình và **tự `GRANT SELECT`** view đó cho `admin_reader`. Engine chỉ đọc `admin_read`, không bao giờ đọc thẳng `job.*`, `escrow.*`… Schema `admin_read` và role `admin_reader` là **của chung**: migration down của service nào cũng chỉ xoá view của service đó, không xoá schema hay role | Service vẫn sở hữu dữ liệu của mình, view là hợp đồng. Đổi/xoá cột mà view đang dùng thì migration fail, buộc sửa view cùng lúc. GRANT tường minh nên không phụ thuộc việc các service migrate bằng cùng DB user. Giả định: mọi service chung một database; nếu tách DB thì view thành read-model nuôi bằng event |
| D3 | Ba lớp chặn: (1) cột/toán tử/hàm gộp chỉ lấy từ whitelist (danh mục `information_schema` + enum trong code), giá trị luôn là tham số `$n`; (2) transaction `READ ONLY` + `SET LOCAL ROLE admin_reader` (role `NOLOGIN` chỉ có `SELECT` trên view `admin_read`); (3) `SET LOCAL statement_timeout = '5s'`. Lỗi Postgres nhóm `22xxx` (dữ liệu sai) luôn thành 400, không bao giờ 500. Gateway: 120 request/phút mỗi admin trên `/admin/query`, mỗi request chở tối đa 25 query | Lỗi ở bộ dựng SQL cũng không đọc được bảng gốc hay ghi được gì. Gom lô để một lần mở dashboard (≤ 24 widget + tra tên) là một request |
| D4 | View **không** chứa: `password_hash`, `nonce`, `token_version`, TOTP, recovery code, khoá/OCR/số giấy tờ KYC, `doc_hashes`, `review_data`, payout account, email/IP mã hoá của người báo cáo, `description`/`deliverables`/`nda_articles` của job, cover letter, `price_avax_wei`, `dek_encrypted`. `jobs.title` chỉ có giá trị khi job `public` (`CASE WHEN visibility = 'public' THEN title END`), job `anonymous`/`nda` trả `NULL` và web hiện "Job bảo mật" kèm icon khoá. **Có** trong view: email của user (admin cần liên hệ) và `violation_reports.reporter_id` (admin xử lý vi phạm cần biết ai báo; chỉ admin thấy, mọi query có audit; view này không lộ ra phía người bị báo cáo) | Nguyên tắc bảo mật 2 trong CLAUDE.md; ADR-012 theo hướng chặt: admin vẫn có id, trạng thái, ngân sách để quản lý job bảo mật, chỉ không tìm theo tên được; ADR-033 (dữ liệu KYC) |
| D5 | `QuerySpec` chỉ trên **một dataset**, không join. Hai chế độ: *raw* (chọn cột, phân trang) và *aggregate* (≤ 3 nhóm theo, ≤ 5 đo lường). Hàm gộp: `count`, `count_distinct`, `sum`, `avg`, `min`, `max`. Nhóm thời gian: `day`, `week`, `month`. Lọc: `eq`, `neq`, `in`, `gt`, `gte`, `lt`, `lte`, `between`, `contains`, `has`, `is_null`, `not_null`, các điều kiện nối bằng AND. **Thời gian luôn theo giờ `Asia/Ho_Chi_Minh`** (`SET LOCAL TimeZone`), và giá trị chỉ có ngày (`YYYY-MM-DD`) được hiểu là **trọn ngày**: cận trên thành `< ngày sau`. Sắp xếp luôn có khoá phụ để phân trang ổn định | Đủ cho "đếm/tổng/trung bình theo X trong khoảng thời gian Y". Tên người ở các cột `*_id` web tra bằng query `users … id in (…)` gửi chung lô, nên không cần join |
| D6 | Mọi ô kết quả trả về dạng **chuỗi** (`expr::text`) hoặc `null`; web tự định dạng theo kiểu cột | Không mất độ chính xác của số tiền lớn (ADR-023: tiền là chuỗi số nguyên), không cần ánh xạ kiểu pgx |
| D7 | `sum`, `avg`, `min`, `max` trên cột tiền (`amount`, `platform_fee`, `seller_net`) của dataset có cột `currency` bị **từ chối** (400), trừ khi spec nhóm theo `currency`, hoặc lọc `currency eq X`, hoặc lọc `currency in [X]` với đúng một giá trị | Đơn hàng có cả `VND` (VietQR, tiền thật) và `AVAX_WEI` (ví demo Fuji, ADR-011): gộp chung ra số vô nghĩa |
| D8 | Biểu đồ: **không thêm dependency**. Tự vẽ SVG 4 loại: bảng, cột, đường, KPI. Đọc skill `dataviz` trước khi viết | CLAUDE.md: thêm dependency phải hỏi. Muốn thêm pie, stacked, heatmap thì đề xuất `recharts` ở ADR riêng |
| D9 | Kéo thả: **HTML5 Drag and Drop gốc**. Mọi thao tác kéo đều có đường thay thế bằng nút "+" (pick) và bàn phím | Không thêm `dnd-kit`. Kéo thả không dùng được trên màn cảm ứng và với trình đọc màn hình |
| D10 | Dashboard lưu trên server, bảng `admin_dashboards` (user-service), **dùng chung** cho mọi admin có `ADMIN_VIEW_ALL`. Chống ghi đè bằng cột `version INTEGER`: `PUT` gửi kèm `version`, server `UPDATE … SET version = version + 1 WHERE id = $1 AND version = $2`; không dòng nào được cập nhật mà dashboard vẫn còn thì 409 `DASHBOARD_CONFLICT`. Web báo "Có admin khác vừa sửa dashboard này" với hai nút *Tải lại* và *Lưu thành dashboard mới*, không có nút ghi đè. Server kiểm từng widget bằng bộ kiểm `QuerySpec`. Chưa có dashboard nào thì web hiện mẫu "Tổng quan" viết sẵn trong code | Admin đổi máy không mất dashboard. Dùng `version` thay vì so `updated_at` vì Postgres lưu tới micro giây còn `Date` của JS chỉ tới mili giây, so thời gian sẽ báo xung đột giả |
| D11 | Khoá tài khoản: `POST /admin/users/:id/ban {reason, until?}` và `POST /admin/users/:id/unban`, quyền `ADMIN_BAN_USER_ALL`. Chỉ khoá được tài khoản mà **mọi role đang có** đều thuộc nhóm người dùng thường `{GUEST, CLIENT, FREELANCER, BOTH}` (theo seed `0001_init_rbac`); có role nào khác thì 403 `PROTECTED_ACCOUNT` "Gỡ role staff trước khi khoá" (gỡ qua `/admin/rbac`, có audit riêng). Không cho tự khoá mình. `ban_until` hết hạn theo kiểu **lười**: một helper `accountIsBanned(acct, now)` (đúng khi `is_banned` và `ban_until` rỗng hoặc còn ở tương lai) thay cho mọi chỗ đang đọc `acct.IsBanned`; `SetBanned` thôi đổi `status` để ban hết hạn không bị `status = 'banned'` giữ lại. View `users` tính `is_banned` theo cùng điều kiện. Ban gọi `RevokeAllForAccount` + audit `account.banned`; access token đã cấp vẫn sống tối đa 15 phút (giống `HandleSuspendRequested`) | Whitelist nên role staff thêm sau này tự được bảo vệ; khoá staff phải là hành động cố ý hai bước. Không cần cron |
| D12 | Web: tách khung sidebar + mobile tabs + sub-header của `DashboardView` thành `WorkspaceShell`; Workspace giữ nguyên giao diện. Prova Admin dùng cùng shell, sidebar: *Tổng quan* (Dashboard, Truy vấn) · *Quản lý* (Người dùng, Job, Tài sản, Đơn hàng & thanh toán, Tranh chấp & vi phạm, Duyệt KYC) · *Demo (mô phỏng)* (4 flow mock cũ, gắn nhãn demo). Xoá `UserManagementView.tsx` (mock) và mục "Quản lý User (Admin)" khỏi sidebar client/freelancer. **`isAdmin(session)` trong `lib/session.ts` là nơi duy nhất quyết định ai là admin** (role `ADMIN` hoặc `SUPER_ADMIN`); `ClientLayout` dùng nó để vào view `admin` và render thẳng `AdminWorkspaceView`; `DashboardView` bỏ hẳn role `admin`; không còn so `role === 'admin'` ở đâu. Session giữ `permissions` lấy từ `GET /me` (đã có sẵn, không cần route mới): thiếu `KYC_REVIEW_ALL` thì ẩn tab Duyệt KYC, thiếu `ADMIN_BAN_USER_ALL` thì ẩn nút Khoá/Mở khoá; vẫn gặp 403 (quyền bị gỡ giữa phiên) thì hiện `ErrorBox` "Bạn không có quyền …". Server vẫn là nơi kiểm quyền thật | "Tái sử dụng Prova Workspace". Một hàm kiểm admin để không lệch. Flow mock giữ lại có nhãn cho tới khi có plan nối `/staff/*` thật |

**Ngoài phạm vi:** join giữa các dataset; nối `DisputeView` với `/staff/*` của dispute-service (plan riêng); hành động admin khác ngoài khoá/mở khoá user và đóng job (dùng lại `POST /moderation/jobs/:id/close`); app Flutter; xuất CSV; phân quyền theo từng dashboard; dọn job/tài sản của người bị khoá.

## Global Constraints

- Nhánh **`feature/admin`** cắt từ `feature/media-images` (đã gồm `feature/payment`, shadcn/ui, `DESIGN.md`, ADR-035, ADR-037). Không commit vào `feature/media-images` hay `feature/payment`.
- Không thêm dependency nào (Go lẫn npm).
- Go: lỗi luôn wrap `fmt.Errorf("Type.Method: %w", err)`; tên test `TestUsecaseName_Scenario_ExpectedResult`; coverage usecase ≥ 80%. Test chạy trong container (AppControl chặn `go test` trên Windows): `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/<svc> -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...` — dưới đây gọi là **GOTEST(<svc>)**.
- Response theo envelope chuẩn `{success, data, error, meta}`; lỗi đầu vào 400 `VALIDATION_ERROR` kèm message nói rõ trường nào sai.
- Schema chỉ đổi qua migration golang-migrate, mỗi migration có `down`. Số đã chốt (kiểm 04/11, chừa chỗ cho plan khác): user-service **0017**, job-service **0017** (0016 để cho plan bàn giao), asset-service **0009**, escrow-service **0012** (0008–0011 để cho plan thanh toán Phần 3–5), dispute-service **0007**. Lưu ý: golang-migrate chỉ chạy version lớn hơn version hiện tại của DB, nên nếu nhánh này merge trước plan thanh toán/bàn giao thì migration số nhỏ hơn của plan kia sẽ bị bỏ qua mà không báo lỗi. Nhánh nào merge sau phải đổi số của mình lên trên số lớn nhất đã có trước khi merge.
- Web: chuỗi song ngữ `t(lang, vn, en)`; tiền VND qua `formatVND`; id/hash `font-mono` + `CopyValue`; dùng lại `project-ui`, `marketplace/ui.tsx`, `components/ui` trước khi viết mới (`apps/web/DESIGN.md`). Query admin của TanStack đặt `refetchOnWindowFocus: false`, `staleTime: 60_000`.
- Không log giá trị lọc của query (có thể là email); audit chỉ ghi dataset và tên cột.
- Dừng sau mỗi Phần, báo test + E2E, chờ owner duyệt rồi mới làm Phần tiếp (memory `feedback-native-execution-phase-approval`). Không dùng subagent.

## Review Focus

1. **Tên cột/toán tử/hàm gộp/sort key giả mạo** (`"status; DROP TABLE"`, `"m9"`, `bucket: "year"`) và **giá trị sai kiểu** (`"abc"` cho cột uuid, `"2026-13-01"`, `"0x1p4"` cho cột số): phải ra lỗi 400 của query đó, không bao giờ 500 hay lọt vào SQL. Test ở Task 3 và Task 4.
2. **Gộp tiền khác loại tiền tệ** (đơn VND + đơn AVAX demo): bị từ chối theo D7; dashboard mẫu luôn lọc `currency = VND` và widget vẫn hiện đúng định dạng VND. Test ở Task 3, Task 8 và Task 12.
3. **Query nặng** (không lọc, `count_distinct` trên bảng lớn): hết 5 giây ra lỗi `QUERY_TIMEOUT` cho riêng query đó, connection trả về pool, query sau chạy bình thường. Test ở Task 4.
4. **Lộ dữ liệu nhạy cảm qua view**: danh mục dataset không được có cột nào khớp `password|token|secret|nonce|totp|recovery|_key|ocr|doc_hash|review_data|_enc|ip_hash|cover_letter|description|dek`; job `nda`/`anonymous` có `title` là `NULL`. Test ở Task 2 (E2E).
5. **Khoá nhầm/khoá quyền lực**: tự khoá mình hoặc khoá tài khoản có role staff phải bị chặn; người bị khoá không refresh được token; hết `ban_until` hoặc mở khoá thì đăng nhập lại được. Test ở Task 5.

---

## Phần A — Backend: dữ liệu admin và query engine

### Task 1: ADR-036, schema `admin_read`, role `admin_reader`, view của user-service

**Files:**
- Create: `docs/decisions/036-prova-admin-query.md` (D1–D12, trạng thái Proposed; ghi rõ lý do giữ `reporter_id` và che `title` job bảo mật)
- Create: `services/user-service/migrations/0017_admin_read.up.sql`, `0017_admin_read.down.sql`
- Modify: `CLAUDE.md` + `AGENTS.md` (một dòng trong "Kiến trúc → Database": *"Dữ liệu cho admin chỉ đi qua view `admin_read.*` do service sở hữu bảng định nghĩa và tự GRANT cho `admin_reader` (ADR-036)"* — owner duyệt dòng này)

**Interfaces:**
- Produces: schema `admin_read`; role `admin_reader` (NOLOGIN, `GRANT admin_reader TO CURRENT_USER`); view `admin_read.users`, `admin_read.user_roles`, `admin_read.kyc_submissions`; bảng `admin_dashboards`.
- Produces (khuôn GRANT mọi service dùng lại ở Task 2):

```sql
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.<view>, … TO admin_reader;
  END IF;
END $$;
```

- [ ] **Step 1: Viết migration up**
  - `CREATE SCHEMA IF NOT EXISTS admin_read`; tạo role trong khối `DO $$ … IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') …` (role là cấp cluster, chạy lại không lỗi); `GRANT USAGE ON SCHEMA admin_read TO admin_reader`.
  - `admin_read.users`: từ `accounts a LEFT JOIN profiles p ON p.id = a.id` — `id, username, email, display_name, status, is_banned` (`a.is_banned AND (a.ban_until IS NULL OR a.ban_until > now())`), `ban_reason, ban_until, roles` (`text[]`, gộp `roles.code` từ `account_roles` đang `is_active`), `kyc_status, country, rating_avg, rating_count, created_at, last_login_at, last_seen_at, onboarding_completed_at, deleted_at`.
  - `admin_read.user_roles`: `account_id, role, assigned_at` (chỉ dòng `is_active`).
  - `admin_read.kyc_submissions`: `id, profile_id, doc_type, status, reject_code, submitted_at, reviewed_at, reviewed_by`.
  - Quy tắc mọi view (cả Task 2): cột không phải kiểu dựng sẵn của Postgres thì ép `::text AS <tên>`; view nào cũng có cột `id` (khoá phụ khi sắp xếp, D5).
  - GRANT 3 view theo khuôn trên.
  - `admin_dashboards (id UUID PK DEFAULT gen_random_uuid(), name VARCHAR(100) NOT NULL, widgets JSONB NOT NULL DEFAULT '[]', version INTEGER NOT NULL DEFAULT 1, created_by UUID NOT NULL REFERENCES accounts(id), created_at, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())` + index `created_by`.
- [ ] **Step 2: Viết migration down:** chỉ `DROP VIEW IF EXISTS` 3 view của user-service và `DROP TABLE IF EXISTS admin_dashboards`. **Không** xoá schema `admin_read`, không xoá role `admin_reader` (view của 4 service khác nằm trong đó, D2).
- [ ] **Step 3: Kiểm** `make migrate-up` trên stack dev, rồi `migrate down 1` + `up` cho user-service. Kỳ vọng: không lỗi; view của service khác (sau Task 2) vẫn còn sau `down`; `SET ROLE admin_reader; SELECT count(*) FROM admin_read.users;` chạy được, `SELECT * FROM accounts` bị `permission denied`.
- [ ] **Step 4: Viết ADR-036 + dòng CLAUDE.md/AGENTS.md, commit**

```bash
git commit -m "feat(user-service): admin_read schema, admin_reader role and user views (ADR-036)"
```

### Task 2: View `admin_read` của job, asset, escrow, dispute

**Files:**
- Create: `services/job-service/migrations/0017_admin_read.{up,down}.sql` — `jobs`, `proposals`, `contracts`
- Create: `services/asset-service/migrations/0009_admin_read.{up,down}.sql` — `assets`
- Create: `services/escrow-service/migrations/0012_admin_read.{up,down}.sql` — `orders`, `payouts`, `refunds`
- Create: `services/dispute-service/migrations/0007_admin_read.{up,down}.sql` — `cases`, `violation_reports`
- Create: `services/asset-service/test/e2e/e2e_admin.py` (theo khuôn `e2e_job.py`, đọc `README.md` cùng thư mục)

**Interfaces:**
- Produces: 9 view; cùng 3 view của Task 1 là **12 dataset**: `users, user_roles, kyc_submissions, jobs, proposals, contracts, assets, orders, payouts, refunds, cases, violation_reports`.

Mỗi file up: `CREATE SCHEMA IF NOT EXISTS admin_read;` (test DB riêng của từng service không chạy migration user-service) → `CREATE OR REPLACE VIEW` → GRANT theo khuôn Task 1. Down chỉ `DROP VIEW IF EXISTS` view của service đó. Cột:

| View | Cột |
|---|---|
| `jobs` | `id, client_id, status, title` (`CASE WHEN visibility = 'public' THEN title END`), `category, project_type, level, visibility, budget_type, budget_min_vnd, budget_max_vnd, duration_days, deadline, flagged` (`flagged_at IS NOT NULL`), `close_reason, published_at, closed_at, created_at, deleted_at` |
| `proposals` | `id, job_id, freelancer_id, price_vnd, days, status, client_status, created_at, withdrawn_at` |
| `contracts` | `id, job_id, client_id, freelancer_id, status, rights_kind, sent_at, signed_at, closed_at, created_at` |
| `assets` | `id, owner_id, title, category, asset_type, status, sale_status, price_vnd, license, detection_verdict, size_bytes, popularity, listed_at, created_at, deleted_at` |
| `orders` | `id, order_code, buyer_id, seller_id, asset_id, payment_rail, currency, amount, platform_fee, seller_net, status, funded_at, completed_at, created_at` |
| `payouts` | `id, order_id, kind, seller_id, currency, amount, status, executed_at, created_at` |
| `refunds` | `id, order_id, currency, amount, reason, status, executed_at, created_at` |
| `cases` | `id, case_no, kind, status, category, order_id, asset_id, opener_id, buyer_id, seller_id, currency, amount, assigned_to, sla_due_at, created_at, updated_at` |
| `violation_reports` | `id, case_id, asset_id, reporter_id` (giữ có chủ đích, D4), `claim_type, is_rights_holder, email_verified` (`email_verified_at IS NOT NULL`), `created_at` |

- [ ] **Step 1: Viết E2E đỏ** trong `e2e_admin.py`: `check_catalog()` gọi `GET /api/v1/admin/datasets` bằng token admin, assert đủ 12 tên dataset, **không** tên cột nào khớp regex Review Focus 4; `check_private_job_title()`: seed một job `nda` và một job `public`, query `jobs` theo `id` ⇒ job `nda` có `title` `null`, job `public` có tên thật.
- [ ] **Step 2: Chạy** trên stack E2E cô lập. Kỳ vọng: FAIL (route chưa có, sẽ xanh sau Task 4).
- [ ] **Step 3: Viết 4 cặp migration** theo bảng trên.
- [ ] **Step 4: Kiểm** `make migrate-up` + `down 1`/`up` từng service. Kỳ vọng: không lỗi; `SET ROLE admin_reader; SELECT count(*) FROM admin_read.orders;` chạy được.
- [ ] **Step 5: Commit** (một commit mỗi service, scope là tên service).

### Task 3: Bộ kiểm và dựng SQL của `QuerySpec`

**Files:**
- Create: `services/user-service/internal/entity/admin_query.go`
- Create: `services/user-service/internal/usecase/admin_query_build.go`
- Test: `services/user-service/internal/usecase/admin_query_build_test.go`

**Interfaces:**
- Produces (entity, JSON tag snake_case theo tên field):

```go
type ColumnType string // "number" | "text" | "id" | "time" | "bool" | "array"
type Column  struct { Name string; Type ColumnType }
type Dataset struct { Name string; Columns []Column }

type QuerySpec struct {
    Dataset    string
    Columns    []string    // raw mode; rỗng = mọi cột
    Dimensions []Dimension // aggregate mode
    Measures   []Measure   // có ≥1 measure ⇒ aggregate mode
    Filters    []Filter
    Sort       []Sort
    Limit      int
    Offset     int
}
type Dimension struct { Column, Bucket string }     // Bucket: "", "day", "week", "month"
type Measure   struct { Agg, Column string }        // Column rỗng chỉ với "count"
type Filter    struct { Column, Op string; Values []string }
type Sort      struct { Key string; Desc bool }     // raw: tên cột; aggregate: "d0".."d2", "m0".."m4"

type ResultColumn struct { Key, Column, Agg, Bucket string; Type ColumnType }
type QueryResult  struct { Columns []ResultColumn; Rows [][]*string; Truncated bool }
```

- Produces (usecase): `func BuildQuery(spec entity.QuerySpec, ds entity.Dataset) (sql string, args []any, cols []entity.ResultColumn, err error)`; lỗi đầu vào bọc `ErrInvalidQuery` (`var ErrInvalidQuery = errors.New("invalid query")`) kèm lý do.
- Produces: `func ColumnTypeOf(pgDataType string) entity.ColumnType` — `smallint|integer|bigint|numeric|real|double precision` → number; `uuid` → id; `timestamp*|date` → time; `boolean` → bool; `ARRAY` → array; còn lại (kể cả `USER-DEFINED`) → text.

Quy tắc (mọi vi phạm ⇒ `ErrInvalidQuery`):
- Cột phải có trong `ds`; định danh chỉ ra SQL qua `pgx.Identifier{name}.Sanitize()`; bảng luôn là `admin_read.<ds.Name>`.
- Giới hạn: `Columns` ≤ 30, `Dimensions` ≤ 3, `Measures` ≤ 5, `Filters` ≤ 10, `Values` ≤ 100 mỗi filter. `Limit` mặc định 100, tối đa 1000 (raw) / 500 (aggregate); `Offset` ≤ 100000. Có `Dimensions` mà không có `Measures` ⇒ lỗi.
- Hàm gộp theo kiểu: `sum|avg` chỉ number; `min|max` number/time; `count` không cột; `count_distinct` mọi kiểu. Bucket chỉ cho time: `date_trunc('<bucket>', col)` (múi giờ đã đặt ở session, Task 4).
- Toán tử theo kiểu: `eq|neq|in` mọi kiểu trừ array; `gt|gte|lt|lte|between` (đúng 2 giá trị) number/time; `contains` text, sinh `col ILIKE '%' || $n || '%' ESCAPE '\'` với `\`, `%`, `_` trong giá trị đã được escape; `has` array (`$n = ANY(col)`); `is_null|not_null` không giá trị.
- Kiểm và ép giá trị: number khớp `^-?[0-9]+(\.[0-9]+)?$` (không dùng `strconv.ParseFloat`, vì nó nhận cả `0x1p4`, `Inf`), cast `$n::numeric`; id qua `uuid.Parse`, cast `$n::uuid`; time nhận RFC3339 hoặc `YYYY-MM-DD` (kiểm bằng `time.Parse`), cast `$n::timestamptz`; bool `true|false`, cast `$n::boolean`.
- **Giá trị chỉ có ngày** trên cột time là trọn ngày (D5); Go tự tính `d+1` rồi truyền làm tham số: `eq d` ⇒ `col >= d AND col < d+1`; `neq d` ⇒ `NOT (…)`; `lte d` ⇒ `col < d+1`; `gt d` ⇒ `col >= d+1`; `between [a, b]` ⇒ `col >= a AND col < b+1`; `gte`, `lt` giữ nguyên. Giá trị RFC3339 dùng đúng như gửi.
- D7: với dataset có cột `currency`, `sum|avg|min|max` trên `amount|platform_fee|seller_net` cần dimension `currency`, hoặc filter `currency eq`, hoặc filter `currency in` đúng 1 giá trị; thiếu ⇒ lỗi `"group or filter by a single currency before aggregating money"`.
- Mỗi biểu thức SELECT bọc `(...)::text AS "d0"/"m0"/<tên cột>`; `ORDER BY` dùng **biểu thức gốc** (cột ra đã là text nên không dùng số thứ tự); aggregate mode `GROUP BY` biểu thức dimension.
- Sắp xếp mặc định khi không có `Sort`: aggregate theo `d0` tăng dần nếu là time, ngược lại `m0` giảm dần; raw theo `created_at` giảm dần nếu có. **Khoá phụ luôn được nối thêm** (D5): raw mode nối `id` nếu `id` chưa nằm trong sort; aggregate mode nối các dimension chưa nằm trong sort. Lấy `LIMIT Limit+1` để biết `Truncated`.

- [ ] **Step 1: Viết test bảng** `TestBuildQuery_*`, tối thiểu:
  - `_RawDefault_OrdersByCreatedAtThenID`: SQL chứa `FROM admin_read."jobs"`, `ORDER BY "created_at" DESC, "id"`, `LIMIT 101`.
  - `_RawSortByStatus_AppendsIDTieBreaker`, `_AggregateSortByMeasure_AppendsDimensionsTieBreaker`.
  - `_CountJobsByStatus_GroupsAndCasts`: `{Dimensions:[{status}], Measures:[{count}]}` → SQL có `GROUP BY "status"`, `count(*)::text`, cols `[{Key:"d0",…},{Key:"m0",Agg:"count"}]`.
  - `_MonthBucket_UsesDateTrunc`: chứa `date_trunc('month', "created_at")`.
  - `_DateOnlyBetween_IncludesWholeLastDay`: `between ["2026-11-01","2026-11-30"]` ⇒ SQL `>= $1::timestamptz AND "created_at" < $2::timestamptz`, args `["2026-11-01","2026-12-01"]`.
  - `_DateOnlyEq_IsWholeDay`, `_DateOnlyGt_StartsNextDay`, `_RFC3339Lte_Unchanged`.
  - `_UnknownColumn_Invalid`, `_InjectedColumnName_Invalid` (`"status; DROP TABLE x"`), `_UnknownSortKey_Invalid` (`"m9"`), `_YearBucket_Invalid`, `_SumOnText_Invalid`, `_ContainsOnNumber_Invalid`, `_BadUUIDValue_Invalid` (`"abc"`), `_BadDate_Invalid` (`"2026-13-01"`), `_HexFloatNumber_Invalid` (`"0x1p4"`), `_BetweenOneValue_Invalid`, `_TooManyDimensions_Invalid`, `_LimitAboveMax_Invalid`: đều `errors.Is(err, ErrInvalidQuery)`.
  - `_ContainsEscapesWildcards`: giá trị `"50%_x"` ra args `["50\%\_x"]`.
  - D7 (dataset `orders`): `_SumAmountWithoutCurrency_Invalid`, `_MaxAmountWithoutCurrency_Invalid`, `_SumAmountFilteredVND_OK`, `_SumAmountInSingleCurrency_OK` (`in ["VND"]`), `_SumAmountInTwoCurrencies_Invalid`, `_SumAmountGroupedByCurrency_OK`.
  - `_ValuesAreParameters`: filter `eq "x' OR 1=1"`, chuỗi SQL không chứa `OR 1=1`, args chứa nguyên giá trị.
  - `TestColumnTypeOf_UserDefined_IsText`.
- [ ] **Step 2: GOTEST(user-service) `-run 'TestBuildQuery|TestColumnTypeOf'`.** Kỳ vọng: FAIL biên dịch.
- [ ] **Step 3: Viết `BuildQuery` và `ColumnTypeOf`.**
- [ ] **Step 4: GOTEST(user-service) cùng `-run` kèm `-cover`.** Kỳ vọng: PASS, file build ≥ 90%.
- [ ] **Step 5: Commit** `feat(user-service): admin QuerySpec validation and SQL builder`

### Task 4: Repository, usecase, route `/admin/datasets`, `/admin/query`, `/admin/dashboards`

**Files:**
- Create: `services/user-service/internal/repository/admin_repository.go`
- Create: `services/user-service/internal/usecase/admin_query_usecase.go` (+ `_test.go`)
- Create: `services/user-service/internal/handler/admin_handler.go` (+ `_test.go`)
- Modify: `services/user-service/main.go` (wire, dùng `requireAuth, requireAdmin` như `NewRBACHandler`)
- Modify: `services/api-gateway/internal/proxy/proxy.go` + test: `api.Post("/admin/query", cfg.RequireAuth, perAccountLimit(120), user)` đặt trước catch-all
- Modify: `services/asset-service/test/e2e/e2e_admin.py`

**Interfaces:**
- Consumes: `BuildQuery`, `ColumnTypeOf`, `ErrInvalidQuery` (Task 3).
- Produces (repository `AdminRepository`):
  - `LoadCatalog(ctx) ([]entity.Dataset, error)` — `information_schema.columns WHERE table_schema = 'admin_read'` theo `table_name, ordinal_position`.
  - `RunQuery(ctx, sql string, args []any) ([][]*string, error)` — `BEGIN READ ONLY`, `SET LOCAL ROLE admin_reader`, `SET LOCAL TimeZone = 'Asia/Ho_Chi_Minh'`, `SET LOCAL statement_timeout = '5s'`, luôn rollback. SQLSTATE `57014` ⇒ `ErrQueryTimeout`; SQLSTATE nhóm `22` (`22P02`, `22007`, `22008`, `22003`…) ⇒ bọc `ErrInvalidQuery`.
  - `ListDashboards`, `GetDashboard(id)`, `CreateDashboard(name, widgets json.RawMessage, by uuid.UUID)`, `UpdateDashboard(id, version int, name, widgets) (newVersion int, err error)` (`UPDATE … SET version = version + 1 … WHERE id = $1 AND version = $2 RETURNING version`; 0 dòng ⇒ còn dòng `id` thì `ErrDashboardConflict`, không còn thì `ErrNotFound`), `DeleteDashboard(id)`.
- Produces (usecase `AdminQueryUsecase`):
  - `Datasets(ctx) ([]entity.Dataset, error)` — cache 5 phút (`// ponytail: cache theo process, view mới hiện sau ≤5 phút`).
  - `RunBatch(ctx, specs []entity.QuerySpec) []entity.BatchItem` với `type BatchItem struct { Data *QueryResult; Error *BatchError }`, `type BatchError struct { Code, Message string }`. Chạy tuần tự, mỗi query một transaction; cả lô có hạn 15 giây (`context.WithTimeout`), query còn lại khi hết hạn nhận `QUERY_TIMEOUT`. Dataset lạ ⇒ nạp lại catalog một lần rồi mới `VALIDATION_ERROR`. Một query lỗi không ảnh hưởng query khác.
  - `SaveDashboard(ctx, id *uuid.UUID, version int, name string, widgets []entity.Widget, by uuid.UUID) (entity.Dashboard, error)`, với `type Widget struct { ID, Title, Viz string; Size int; Query QuerySpec }`, `type Dashboard struct { ID uuid.UUID; Name string; Widgets []Widget; Version int; UpdatedAt time.Time }` — kiểm `name` 1–100 ký tự, ≤ 24 widget, `Viz ∈ {table,bar,line,kpi}`, `Size ∈ {1,2,3}`, mỗi `Query` qua `BuildQuery`.
- Produces (HTTP, dưới `/api/v1`, mọi route sau `requireAuth` + `RequirePermission("ADMIN_VIEW_ALL", Action: "ADMIN_ACCESS")`):
  - `GET /admin/datasets` → `{datasets: Dataset[]}`
  - `POST /admin/query` body `{queries: QuerySpec[]}` (1–25; ngoài khoảng ⇒ 400 `VALIDATION_ERROR` cho cả request) → 200 `{results: BatchItem[]}` cùng thứ tự; lỗi từng query nằm trong `results[i].error` với code `VALIDATION_ERROR` hoặc `QUERY_TIMEOUT` ("thu hẹp bộ lọc hoặc khoảng thời gian"). Audit metadata chỉ `{datasets, columns}`.
  - `GET /admin/dashboards` → `{dashboards: Dashboard[]}`; `POST /admin/dashboards` → 201; `PUT /admin/dashboards/:id` body có `version` → 200 `Dashboard` (version mới); sai version ⇒ 409 `DASHBOARD_CONFLICT`; `DELETE /admin/dashboards/:id` → 200; id lạ ⇒ 404.

- [ ] **Step 1: Viết test đỏ**
  - usecase (repo giả): `TestAdminQueryUsecase_RunBatch_UnknownDatasetReloadsCatalogOnce`, `_RunBatch_OneInvalidOthersSucceed`, `_RunBatch_TimeoutMapsToQueryTimeout`, `_RunBatch_DeadlineStopsRemaining`, `TestAdminQueryUsecase_SaveDashboard_RejectsInvalidWidgetQuery`, `_SaveDashboard_Rejects25Widgets`, `_SaveDashboard_StaleVersion_ErrDashboardConflict`.
  - handler: `TestAdminHandler_Query_NonAdmin_403`, `_Query_26Queries_400`, `_Query_InvalidSpec_ReturnsPerQueryError`, `_Query_OK_ReturnsEnvelope`, `_UpdateDashboard_Conflict_409`.
  - integration (test DB, theo khuôn integration test sẵn có của user-service): `TestAdminRepository_RunQuery_CannotReadBaseTable` (`SELECT * FROM accounts` ⇒ lỗi permission), `_RunQuery_CannotWrite`, `_RunQuery_SleepTimesOut` (`SELECT pg_sleep(6)` ⇒ `ErrQueryTimeout`, ngay sau đó `SELECT 1` chạy được), `_RunQuery_BadCast_ErrInvalidQuery` (`SELECT 'abc'::int`), `_RunQuery_UsesVietnamTimeZone` (`SELECT current_setting('TimeZone')` = `Asia/Ho_Chi_Minh`), `_UpdateDashboard_StaleVersion_ErrDashboardConflict`.
  - gateway: `/admin/query` lần thứ 121 trong một phút ⇒ 429.
  - E2E `e2e_admin.py`: user thường ⇒ 403; admin đếm `jobs` theo `status` khớp số job seed; lô 3 query trong đó 1 có cột giả ⇒ 200, `results[1].error.code == "VALIDATION_ERROR"`, hai query kia có dữ liệu; filter `contains "%"` không trả mọi dòng.
- [ ] **Step 2: GOTEST(user-service) + GOTEST(api-gateway).** Kỳ vọng: FAIL.
- [ ] **Step 3: Viết repository, usecase, handler, wiring, route gateway.**
- [ ] **Step 4: GOTEST(user-service) `-cover`, GOTEST(api-gateway), E2E `check_catalog` + `check_private_job_title` + phần query.** Kỳ vọng: PASS, usecase ≥ 80%, E2E Task 2 giờ xanh.
- [ ] **Step 5: Commit** `feat(user-service): admin query batch, datasets and dashboards endpoints` + `feat(api-gateway): rate limit admin query`

### Task 5: Khoá / mở khoá tài khoản

**Files:**
- Create: `services/user-service/internal/usecase/admin_user_usecase.go` (+ `_test.go`)
- Create: `services/user-service/internal/usecase/ban.go` (helper `accountIsBanned`)
- Modify: `services/user-service/internal/usecase/auth_usecase.go` (`guardAccountLoginable`), `rbac_usecase.go` (`CheckPermission`), `internal/repository/account_repository.go` (`SetBanned` thôi ghi `status`)
- Modify: `services/user-service/internal/handler/admin_handler.go`, `main.go` (guard riêng `RequirePermission("ADMIN_BAN_USER_ALL", Action: "ADMIN_BAN_USER")`)
- Modify: `services/asset-service/test/e2e/e2e_admin.py`

**Interfaces:**
- Produces: `func accountIsBanned(a *entity.Account, now time.Time) bool` — `a.IsBanned && (a.BanUntil == nil || a.BanUntil.After(now))`. Thay cho `acct.IsBanned` ở `auth_usecase.go:197` và `rbac_usecase.go:179` (`OnChainBanned` giữ nguyên). Case `StatusBanned` trong `guardAccountLoginable` giữ cho tài khoản cũ; ban mới không còn đặt `status = 'banned'`.
- Consumes: `accounts.SetBanned`, `accounts.GetByID`, `refresh.RevokeAllForAccount`, `rbac.AccountRoles`, `enqueueAudit` như `suspend_usecase.go`.
- Produces: `func (u *AdminUserUsecase) Ban(ctx, actor, target uuid.UUID, reason string, until *time.Time) error`, `Unban(ctx, actor, target uuid.UUID) error`; `var userRoles = map[string]bool{"GUEST": true, "CLIENT": true, "FREELANCER": true, "BOTH": true}`; lỗi `ErrCannotBanSelf`, `ErrProtectedAccount`, `ErrNotFound`. HTTP: `POST /admin/users/:id/ban {reason (1–500 ký tự), until? (RFC3339, phải ở tương lai)}`, `POST /admin/users/:id/unban` → 200 `{account_id, is_banned}`; tự khoá ⇒ 400 `CANNOT_BAN_SELF`; đích có role ngoài `userRoles` ⇒ 403 `PROTECTED_ACCOUNT` "Gỡ role staff trước khi khoá"; id lạ ⇒ 404. Lặp lại ban/unban là idempotent.

- [ ] **Step 1: Đọc lại** mọi đường cấp token đang gọi `guardAccountLoginable` (`auth_usecase.go` login + refresh, `email_auth.go`, `mfa.go`, `oauth_auth.go`, `privy_auth.go`, `wallet_auth.go`) và chỗ đọc `IsBanned` trong `rbac_usecase.go`; xác nhận không còn chỗ nào đọc `IsBanned` trực tiếp ngoài hai chỗ trên (`grep -rn "IsBanned" internal`).
- [ ] **Step 2: Viết test đỏ:**
  - `TestAccountIsBanned_*`: không ban ⇒ false; ban không hạn ⇒ true; hạn ở tương lai ⇒ true; hạn đã qua ⇒ false.
  - `TestLogin_BanExpired_Allowed` (login thành công khi `is_banned` còn bật nhưng `ban_until` đã qua), `TestRefresh_Banned_ErrAccountBanned`, `TestRBACUsecase_CheckPermission_BanExpired_Allowed`.
  - `TestAdminUserUsecase_Ban_RevokesRefreshTokensAndAudits`, `_Ban_Self_ErrCannotBanSelf`, `_Ban_StaffRoleTarget_ErrProtectedAccount` (đích có `CLIENT` + `MODERATOR`), `_Ban_UnknownAccount_ErrNotFound`, `_Ban_DoesNotChangeStatus`, `_Unban_ClearsBan`.
  - handler `_Ban_PastUntil_400`, `_Ban_EmptyReason_400`.
  - E2E: admin ban user B ⇒ refresh của B trả 401; unban ⇒ B đăng nhập lại được; ban chính mình ⇒ 400; ban một tài khoản `MODERATOR` ⇒ 403; ban B với `until` 5 giây tới, chờ hết hạn ⇒ B đăng nhập được và `users.is_banned` của B là `false`.
- [ ] **Step 3: GOTEST(user-service).** Kỳ vọng: FAIL.
- [ ] **Step 4: Viết helper, sửa `SetBanned`, `guardAccountLoginable`, `CheckPermission`, viết usecase + route.**
- [ ] **Step 5: GOTEST(user-service) `-cover` + E2E `e2e_admin.py` toàn bộ.** Kỳ vọng: PASS, test auth cũ vẫn xanh.
- [ ] **Step 6: Commit** `feat(user-service): admin ban and unban with lazy ban expiry`

**⏸ Dừng Phần A:** báo kết quả GOTEST, coverage, E2E; chờ owner duyệt.

---

## Phần B — Prova Admin dùng lại khung Workspace

### Task 6: Tách `WorkspaceShell` khỏi `DashboardView`

**Files:**
- Create: `apps/web/app/components/workspace/WorkspaceShell.tsx` (+ `WorkspaceShell.test.tsx`)
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` (sidebar, mobile tabs, sub-header chuyển sang shell; bỏ mục `user-management`)
- Modify: `apps/web/app/components/workspace/DashboardView.test.tsx` (chỉ sửa hoặc xoá assertion liên quan mục `user-management`; mọi assertion giao diện khác giữ nguyên)

**Interfaces:**
- Produces:

```ts
export interface ShellNavItem { id: string; label: string; icon: LucideIcon; badge?: string }
export interface ShellNavGroup { title?: string; items: ShellNavItem[] }
export interface WorkspaceShellProps {
  page: string;                         // giá trị data-workspace-page, vd. "client/post-job"
  roleLabel: string;                    // badge cạnh breadcrumb
  breadcrumb: string;                   // tên tab đang mở
  top?: React.ReactNode;                // ô đầu sidebar (công tắc Client/Free của Workspace)
  groups: ShellNavGroup[];
  mobileTabs: ShellNavItem[];
  isActive: (id: string) => boolean;
  onSelect: (id: string) => void;
  mainClassName?: string;               // mặc định 'max-w-[1280px]'
  children: React.ReactNode;
}
export default function WorkspaceShell(props: WorkspaceShellProps): JSX.Element
```

Markup, class, thuộc tính `data-workspace-surface` của shell giữ **y hệt** markup hiện tại trong `DashboardView` (refactor, không đổi giao diện).

- [ ] **Step 1: Viết test đỏ** `WorkspaceShell.test.tsx`: render 2 group, nút active có `bg-brand-cobalt`, bấm item gọi `onSelect(id)`, group có `title` hiện tiêu đề, badge hiện số; `data-workspace-page` đúng giá trị `page`.
- [ ] **Step 2:** `cd apps/web && npx vitest run app/components/workspace/WorkspaceShell.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết shell, chuyển `DashboardView` sang dùng shell, bỏ mục `user-management`.**
- [ ] **Step 4:** `npx vitest run app/components/workspace` + `npm run typecheck`. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `refactor(web): extract WorkspaceShell from DashboardView`

### Task 7: `isAdmin`, quyền trong session, `AdminWorkspaceView` mới trên shell

**Files:**
- Modify: `apps/web/lib/session.ts` (+ `session.test.ts`): `isAdmin`, `hasPermission`, trường `permissions`; dòng `role:` ở `:69` dùng `isAdmin`
- Modify: `apps/web/app/components/shared/ClientLayout.tsx` (+ `ClientLayout.test.tsx`): mọi chỗ so `role === 'admin'` / `role !== 'admin'` / `roles.includes('ADMIN')` đổi sang `isAdmin(session)`; view `admin` render thẳng `AdminWorkspaceView`
- Modify: `apps/web/app/components/workspace/DashboardView.tsx`: bỏ nhánh `userRole === 'admin'` và giá trị `'admin'` khỏi kiểu `userRole`/`initialUserRole`
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (viết lại: shell + điều hướng tab)
- Create: `apps/web/app/components/admin/AdminDemoFlows.tsx` (chuyển nguyên 4 flow mock cũ vào đây, thêm băng "Demo — mô phỏng, không gửi giao dịch thật")
- Delete: `apps/web/app/components/admin/UserManagementView.tsx`
- Modify: `apps/web/lib/nav.ts` (+ tham số `user`), `apps/web/lib/nav.test.ts`
- Test: `apps/web/app/components/admin/AdminWorkspaceView.test.tsx`

**Interfaces:**
- Produces (`lib/session.ts`): `Session.permissions: string[]` (map từ `GET /me` `permissions`, chấp nhận phần tử là chuỗi hoặc `{code}` như cách đang map `roles`); `export function isAdmin(s: Session | null): boolean` (role `ADMIN` hoặc `SUPER_ADMIN`); `export function hasPermission(s: Session | null, code: string): boolean`.
- Produces: tab id `admin-dashboard` (mặc định), `admin-query`, `admin-users`, `admin-user` (chi tiết, `?user=<uuid>`), `admin-jobs`, `admin-assets`, `admin-orders`, `admin-cases`, `kyc-review` (chỉ khi `hasPermission(s, 'KYC_REVIEW_ALL')`), `demo-flows`. Tab đọc/ghi qua `readNav`/`writeNav` như Workspace; `dashboardHref(tab, 'admin')` dùng được.
- Các tab của Phần C/D tạm render `EmptyState` "Đang xây dựng" cho tới task của chúng.

- [ ] **Step 1: Viết test đỏ:**
  - `session.test.ts`: `isAdmin` đúng với `ADMIN`, đúng với `SUPER_ADMIN`, sai với `CLIENT`/`MODERATOR`/`null`; `permissions` map đúng từ cả hai dạng.
  - `ClientLayout.test.tsx`: session `ADMIN` vào được view `admin`; session `SUPER_ADMIN` vào được; user thường mở `?v=admin` bị đưa về `dashboard`.
  - `AdminWorkspaceView.test.tsx`: sidebar có 3 group đúng tên VN/EN; mặc định mở `admin-dashboard`; có `KYC_REVIEW_ALL` thì `?tab=kyc-review` mở `KycReviewView`, thiếu quyền thì không có tab đó; tab `demo-flows` có nhãn demo.
  - `nav.test.ts`: `readNav` đọc được `user`.
- [ ] **Step 2:** `npx vitest run lib/session.test.ts lib/nav.test.ts app/components/admin app/components/shared/ClientLayout.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.** Sub-header ghi "Prova Admin"; `roleLabel` = `ADMIN` hoặc `SUPER_ADMIN` theo session. Sau khi sửa, `grep -rn "=== 'admin'\|!== 'admin'\|includes('ADMIN')" apps/web/app apps/web/lib` chỉ còn khớp trong `isAdmin` và trong `UserProfileDropdown` (nếu còn, chuyển luôn sang `isAdmin`).
- [ ] **Step 4:** `npx vitest run` toàn bộ + `npm run typecheck` + `npm run lint`. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): Prova Admin shell, single isAdmin check and session permissions`

**⏸ Dừng Phần B:** owner xem giao diện Workspace (không đổi) và Prova Admin (sidebar mới) trên `npm run dev`, với một tài khoản `ADMIN` và một `SUPER_ADMIN`.

---

## Phần C — Màn quản lý

### Task 8: `lib/adminQuery.ts` — client cho query engine

**Files:**
- Create: `apps/web/lib/adminQuery.ts`, `apps/web/lib/adminQuery.test.ts`

**Interfaces:**
- Consumes: `api`, `errorMessage` từ `lib/api.ts`; `formatVND` từ `lib/format.ts`.
- Produces: kiểu TS khớp 1-1 entity Go của Task 3/4 (`ColumnType`, `Dataset`, `QuerySpec`, `QueryResult`, `BatchItem`, `Widget`, `Dashboard`), và:
  - `useDatasets()` — `staleTime` 5 phút.
  - `useAdminQueries(specs: QuerySpec[]): { items: BatchItem[] | undefined; isLoading; error; refetch }` — **một** request `POST /admin/query` cho cả mảng (chia lô 25 nếu dài hơn), key `['admin-query', specs]`, `placeholderData: keepPreviousData`, `refetchOnWindowFocus: false`, `staleTime: 60_000`.
  - `useAdminQuery(spec: QuerySpec | null)` — bọc `useAdminQueries([spec])`, không chạy khi `spec` null.
  - `useUserNames(ids: string[]): Map<string, string>` — query `users` cột `id, display_name, username`, filter `id in`, ≤ 100 id mỗi spec, các spec gửi chung một lô.
  - `useDashboards()`, `saveDashboard(d): Promise<Dashboard>` (409 ⇒ ném `DashboardConflictError`), `deleteDashboard(id)`, `banUser(id, reason, until?)`, `unbanUser(id)`.
  - `isForbidden(err): boolean` — lỗi HTTP 403; màn admin dùng để hiện `ErrorBox` "Bạn không có quyền thực hiện thao tác này" thay cho lỗi chung.
  - `datasetLabel(name, lang)`, `columnLabel(dataset, column, lang)` — bảng nhãn VN/EN cho 12 dataset; thiếu nhãn thì trả tên gốc.
  - `currencyOf(spec: QuerySpec, cols: ResultColumn[], row: (string | null)[]): string | null` — lấy từ cột `currency` trong dòng nếu có, nếu không thì từ filter `currency eq X` hoặc `currency in [X]` một giá trị của spec.
  - `formatCell(col: ResultColumn, value: string | null, ctx: { spec: QuerySpec; cols: ResultColumn[]; row: (string | null)[] }, lang): string` — `null` ⇒ `—`; cột kết thúc `_vnd` ⇒ `formatVND`; `amount|platform_fee|seller_net` (kể cả khi là measure `m*` của các cột này) theo `currencyOf`: `VND` ⇒ `formatVND`, `AVAX_WEI` ⇒ số thô + "(demo)", không rõ ⇒ số thô; time ⇒ ngày giờ VN; bool ⇒ Có/Không; cột `title` của dataset `jobs` mà `null` ⇒ "Job bảo mật" (component tự gắn icon khoá).
  - `ADMIN_LIST_PRESETS: Record<'users'|'jobs'|'assets'|'orders'|'cases', { dataset: string; columns: string[]; search: string; filters: { label: [string, string]; filter: Filter }[] }>` — `users`: tìm theo `email`; chip "Đang hoạt động / Bị khoá / Đã xoá". `jobs`: tìm `title` (chỉ ra job public, ghi chú dưới ô tìm); chip theo `status` + "Bị gắn cờ". `assets`: tìm `title`; chip `sale_status`. `orders`: tìm `order_code`; chip `status` + "Chỉ VietQR". `cases`: tìm `case_no`; chip `kind`.

- [ ] **Step 1: Viết test đỏ:** `formatCell` (VND theo cột `currency` của dòng; **VND theo filter `currency eq VND` khi kết quả không có cột `currency`**; VND theo `in ["VND"]`; AVAX demo; null; bool; ngày; title job bảo mật); `columnLabel` fallback; `useAdminQueries` với 3 spec gửi đúng một request; `useUserNames` cho 3 id gửi đúng một request; `saveDashboard` nhận 409 ném `DashboardConflictError`; `isForbidden`.
- [ ] **Step 2:** `npx vitest run lib/adminQuery.test.ts`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** chạy lại. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin query client and labels`

### Task 9: `DataTable`, danh sách người dùng, chi tiết người dùng

**Files:**
- Create: `apps/web/app/components/admin/DataTable.tsx` (+ test)
- Create: `apps/web/app/components/admin/EntityListView.tsx` (+ test)
- Create: `apps/web/app/components/admin/UserDetailView.tsx` (+ test)
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (gắn tab `admin-users`, `admin-user`)

**Interfaces:**
- Consumes: Task 8; `hasPermission` (Task 7).
- Produces:
  - `DataTable({ result, spec, dataset, lang, sort, onSort, onRowClick?, userNames? })` — header bấm để đổi sort (`aria-sort`), ô cột `*_id` trỏ tới user hiện tên từ `userNames` và là link mở `admin-user`; id khác `font-mono` rút gọn + `CopyValue`; ô định dạng bằng `formatCell`; có loading (`Shimmer`), lỗi có nút thử lại (`ErrorBox`; 403 hiện thông báo thiếu quyền), rỗng (`EmptyState`).
  - `EntityListView({ preset, lang, extraFilters?: Filter[], onOpenUser, onRowClick? })` — ô tìm (debounce 300ms, `contains`), chip lọc (`FilterTabs`), phân trang 50 dòng (nút trước/sau, dùng `Truncated`), sort bằng header. Dữ liệu trang và tra tên người đi chung một lô.
  - `UserDetailView({ userId, lang, onOpenUser })` — đầu trang: tên, email, username, trạng thái, role, KYC, ngày tạo, đăng nhập cuối, hạn khoá nếu có; nút **Khoá** (dialog `Dialog` + `DIALOG_BTN`: lý do bắt buộc, `DateField` hạn tuỳ chọn) / **Mở khoá**, chỉ hiện khi `hasPermission(session, 'ADMIN_BAN_USER_ALL')` **và** mọi role của user nằm trong nhóm người dùng thường (cùng danh sách D11); 403 `PROTECTED_ACCOUNT` từ server hiện nguyên thông báo. Tab (`FilterTabs`): *Job đã đăng* (`jobs client_id`), *Đề xuất* (`proposals freelancer_id`), *Hợp đồng* (`contracts` hai danh sách: là client / là freelancer), *Tài sản* (`assets owner_id`), *Đơn hàng* (`orders` mua / bán), *Tranh chấp* (`cases` là người mua / người bán), *KYC* (`kyc_submissions profile_id`). Mỗi tab là một `EntityListView` với `extraFilters`. Số đếm trên thanh tab: **một** lô gồm query `users` của đầu trang và 7 query `count`.

- [ ] **Step 1: Viết test đỏ:** `DataTable` bấm header đổi `onSort`, ô `client_id` hiện tên và gọi `onOpenUser`, title job `null` hiện "Job bảo mật"; `EntityListView` gõ tìm ra spec có `contains` sau debounce, chip đổi filter, trang 2 có `offset: 50`; `UserDetailView`: mở trang gửi đúng một request cho đầu trang + số đếm; khoá với lý do rỗng không gửi được, gửi đúng `banUser`, thành công thì trạng thái đổi sang "Bị khoá"; user có role `MODERATOR` không có nút khoá; admin thiếu `ADMIN_BAN_USER_ALL` không có nút khoá; tab *Tài sản* gửi filter `owner_id eq <userId>`; API trả 403 hiện thông báo thiếu quyền.
- [ ] **Step 2:** `npx vitest run app/components/admin`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** chạy lại + `npm run typecheck`. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin user list and user detail`

### Task 10: Danh sách Job, Tài sản, Đơn hàng, Tranh chấp

**Files:**
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (4 tab dùng `EntityListView` với preset tương ứng)
- Create: `apps/web/app/components/admin/RowDrawer.tsx` (+ test) — bấm dòng mở panel bên phải hiện mọi cột của dòng đó (nhãn + `formatCell`)

**Interfaces:**
- Consumes: `EntityListView`, `ADMIN_LIST_PRESETS`, hàm đóng job của moderation trong `lib/jobs.ts` (route `POST /moderation/jobs/:id/close`; kiểm tên hàm thật trước khi dùng, chưa có thì thêm cạnh các hàm moderation khác).
- Produces: `RowDrawer({ dataset, row, columns, spec, lang, onClose, actions? })`; với job đang `OPEN`: nút **Đóng job** (lý do bắt buộc) gọi route moderation, xong thì invalidate `['admin-query']`.

- [ ] **Step 1: Viết test đỏ:** `RowDrawer` hiện đủ cột có nhãn, Esc đóng (`useDialogFocus`); job `OPEN` có nút đóng, job `CLOSED` không có.
- [ ] **Step 2:** `npx vitest run app/components/admin/RowDrawer.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** `npx vitest run` toàn bộ + typecheck. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin job, asset, order and case lists`

**⏸ Dừng Phần C:** UAT trên stack dev với dữ liệu seed: tìm user → mở chi tiết → thấy job/tài sản/đơn của user đó → khoá → user bị đá ra sau khi access token hết hạn → mở khoá; job NDA hiện "Job bảo mật".

---

## Phần D — Dashboard truy vấn linh động

### Task 11: `QueryBuilder` — kéo thả hoặc pick

**Files:**
- Create: `apps/web/app/components/admin/QueryBuilder.tsx` (+ test)
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (tab `admin-query` = builder + kết quả)

**Interfaces:**
- Consumes: `useDatasets`, `useAdminQuery`, `columnLabel`, `DataTable`.
- Produces: `QueryBuilder({ value: QuerySpec, onChange: (s: QuerySpec) => void, lang })` và `function defaultViz(spec: QuerySpec, ds: Dataset): Widget['viz']` — 0 dimension + 1 measure ⇒ `kpi`; dimension đầu là time ⇒ `line`; 1 dimension ⇒ `bar`; còn lại ⇒ `table`.

Bố cục:
- Trái: chọn dataset (`select` có nhãn) + danh sách trường, mỗi trường là chip `draggable` có icon theo kiểu (số, chữ, id, thời gian, đúng/sai, mảng) và nút "+" mở menu *Nhóm theo / Đo lường / Lọc / Cột*.
- Phải: 4 ô thả *Nhóm theo*, *Đo lường*, *Lọc*, *Cột (chế độ bảng)*. `onDragOver` chỉ `preventDefault` khi trường hợp lệ cho ô đó; ô hợp lệ sáng viền cobalt khi kéo qua.
- Mặc định khi thả: Đo lường — number ⇒ `sum`, còn lại ⇒ `count_distinct`; nút "Đếm số dòng" thêm `count`. Nhóm theo cột time ⇒ bucket `month`. Mỗi chip trong ô có menu đổi hàm gộp/bucket, nút xoá có `aria-label`. Thả cột tiền vào *Đo lường* trên dataset có `currency` mà chưa nhóm/lọc theo `currency` thì builder tự thêm *Nhóm theo `currency`* và báo một dòng lý do (D7), để query không bị server từ chối.
- Chip lọc mở editor tại chỗ: toán tử hợp lệ theo kiểu, ô nhập theo kiểu (`DateField` cho time, gửi `YYYY-MM-DD`; số; text; Có/Không; nhiều giá trị cho `in`).
- Đổi spec ⇒ `onChange`; tab `admin-query` chạy query sau 400ms debounce, hiện lỗi của query (`results[0].error`) ngay dưới builder (`ErrorBox`), kết quả hiện bằng `defaultViz` (Task 12 thêm biểu đồ; trước đó là `DataTable`).

- [ ] **Step 1: Viết test đỏ:** thả (giả lập `dragstart`/`drop` với `dataTransfer`) trường `status` vào *Nhóm theo* ⇒ spec có dimension `status`; pick "+ → Đo lường" trên `budget_max_vnd` ⇒ measure `sum`; text không có lựa chọn `sum`; thả `amount` của `orders` vào *Đo lường* ⇒ spec có thêm dimension `currency`; thêm lọc `created_at between` ⇒ 2 giá trị dạng ngày; xoá chip bằng bàn phím (Enter trên nút xoá); `defaultViz` 4 trường hợp; đổi dataset xoá spec cũ.
- [ ] **Step 2:** `npx vitest run app/components/admin/QueryBuilder.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** chạy lại + typecheck. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin drag-and-drop query builder`

### Task 12: Biểu đồ SVG và dashboard

**Files:**
- Create: `apps/web/app/components/admin/AdminChart.tsx` (+ test)
- Create: `apps/web/app/components/admin/AdminDashboardView.tsx` (+ test)
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (tab `admin-dashboard`; tab `admin-query` thêm nút "Lưu vào dashboard")

**Interfaces:**
- Consumes: `useAdminQueries`, `useDashboards`, `saveDashboard`, `DashboardConflictError`, `QueryBuilder`, `defaultViz`, `formatCell`.
- Produces:
  - `AdminChart({ viz, result, spec, lang })` — `kpi`: số lớn + nhãn measure; `bar`: cột ngang, ≤ 30 nhóm (nhiều hơn thì "và N nhóm khác" + gợi ý xem bảng); `line`: trục thời gian theo `d0`, một đường mỗi measure (≤ 5); `table`: `DataTable`. Mọi giá trị qua `formatCell` (nên widget lọc `currency = VND` hiện đúng VND). Mọi biểu đồ có `role="img"` + `aria-label` mô tả, `<title>` mỗi điểm làm tooltip, nút "Xem bảng". Màu, trục, lưới theo skill `dataviz` (**đọc skill trước khi viết dòng chart đầu tiên**) và token `DESIGN.md`, đủ light/dark.
  - `AdminDashboardView({ lang, onEditWidget })` — chọn dashboard (select + "Tạo mới" + "Xoá" có xác nhận); lưới `grid-cols-1 lg:grid-cols-3`, widget chiếm `Size` cột. Mọi widget của dashboard chạy trong **một** lô `useAdminQueries`; lỗi nằm ở `results[i].error` của từng widget và chỉ widget đó hiện `ErrorBox` (vd. widget dùng cột đã bị bỏ khỏi view), các widget khác vẫn hiện. Chế độ *Sửa*: kéo thả đổi thứ tự (HTML5 DnD; kèm nút ↑/↓), đổi cỡ S/M/L, đổi tên, xoá, "Sửa truy vấn" mở `admin-query` với spec của widget; *Lưu* gọi `saveDashboard` với `version` đang giữ. Nhận `DashboardConflictError` thì mở dialog "Có admin khác vừa sửa dashboard này" với hai nút *Tải lại* (bỏ thay đổi, tải bản mới) và *Lưu thành dashboard mới* (POST bản đang sửa với tên "<tên> (bản của tôi)"); không có nút ghi đè.
  - `export const OVERVIEW_TEMPLATE: Widget[]` — mẫu khi chưa có dashboard nào: KPI tổng user (`users`, `count`, lọc `deleted_at is_null`); user mới theo tuần (line, `created_at` week); job theo trạng thái (bar); tài sản theo `sale_status` (bar); doanh thu đơn hoàn tất theo tháng (line, `orders`, `sum amount`, lọc `status eq COMPLETED` **và `currency eq VND`**); tranh chấp theo `kind` (bar). Nút "Lưu mẫu này thành dashboard".

- [ ] **Step 1: Viết test đỏ:** `AdminChart` `kpi` hiện số đã format; widget doanh thu của `OVERVIEW_TEMPLATE` hiện giá trị dạng VND; `bar` với 35 nhóm vẽ 30 cột + dòng "và 5 nhóm khác"; `line` có `aria-label`; dashboard 6 widget gửi đúng một request; một widget có `error` hiện `ErrorBox` trong khi widget khác vẫn hiện; chế độ sửa: nút ↓ đổi thứ tự, *Lưu* gửi `widgets` đúng thứ tự mới kèm `version`; lưu nhận 409 mở dialog xung đột, *Tải lại* gọi lại `useDashboards`, *Lưu thành dashboard mới* gọi POST; chưa có dashboard thì hiện `OVERVIEW_TEMPLATE`; mọi query `sum amount` trong `OVERVIEW_TEMPLATE` có `currency eq VND`.
- [ ] **Step 2:** `npx vitest run app/components/admin`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** `npx vitest run` toàn bộ + `npm run typecheck` + `npm run lint` + `npm run build` (dừng `next dev` trước). Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin dashboards with SVG charts`

### Task 13: E2E dashboard + HANDOVER

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_admin.py` — tạo dashboard có 1 widget hợp lệ ⇒ 201 `version 1`; widget có query sai ⇒ 400; sửa với `version 1` ⇒ 200 `version 2`; sửa lần nữa với `version 1` ⇒ 409 `DASHBOARD_CONFLICT`; xoá ⇒ 200; mọi query trong `OVERVIEW_TEMPLATE` (copy JSON vào script) gửi chung một lô ⇒ mọi `results[i]` có `data`
- Create: `docs/admin/HANDOVER.md`
- Modify: `docs/decisions/036-prova-admin-query.md` (ghi kết quả, giữ Proposed tới khi owner duyệt)

`HANDOVER.md` gồm:
- Nguyên tắc không phá: chỉ đọc qua `admin_read`; view không chứa cột ở D4, `jobs.title` che với job không public; mỗi migration tự GRANT view của mình; down không xoá schema/role chung.
- "Thêm một dataset" = thêm view trong migration của service sở hữu (cột `id`, ép `::text` cho kiểu tự định nghĩa, GRANT theo khuôn) + nhãn trong `lib/adminQuery.ts`.
- **Đổi view an toàn:** thêm cột ở **cuối** view thì dùng `CREATE OR REPLACE VIEW` được. Bỏ, đổi tên, đổi kiểu hoặc đổi thứ tự cột thì phải `DROP VIEW` rồi `CREATE` lại (kèm GRANT) trong cùng một migration, và migration down phải tạo lại view cũ. Widget đã lưu mà dùng cột bị bỏ sẽ báo lỗi riêng ở widget đó, không làm hỏng cả dashboard; sửa widget bằng "Sửa truy vấn".
- Bẫy: số migration trùng với plan khác; cache catalog 5 phút; ban hết hạn là kiểu lười (`accountIsBanned`), `is_banned` trong bảng có thể vẫn `true` sau khi hết hạn.

- [ ] **Step 1:** viết phần E2E mới, chạy trên stack E2E cô lập. Kỳ vọng: xanh, tổng số E2E các file cũ không giảm.
- [ ] **Step 2:** viết HANDOVER, chạy `graphify update .`.
- [ ] **Step 3: Commit** `test(user-service): e2e admin dashboards` + `docs: Prova Admin handover`

**⏸ Dừng Phần D:** UAT: kéo `status` của `jobs` vào *Nhóm theo* ra biểu đồ cột; kéo `created_at` (tháng) + đo `count` ra biểu đồ đường; lưu vào dashboard; admin thứ hai mở thấy cùng dashboard; hai admin cùng sửa, người lưu sau thấy dialog xung đột.
