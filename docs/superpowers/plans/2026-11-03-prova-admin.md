# Prova Admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner mặc định chạy Native, dừng sau mỗi Phần để duyệt) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin có khu "Prova Admin" dùng lại khung Prova Workspace để quản lý người dùng (xem job, đề xuất, hợp đồng, tài sản, đơn hàng, tranh chấp, KYC của từng người; khoá/mở khoá tài khoản), xem danh sách job/tài sản/đơn hàng/tranh chấp toàn hệ thống, và có dashboard truy vấn linh động: kéo thả hoặc bấm chọn trường để ra số liệu, biểu đồ, rồi lưu thành dashboard dùng chung.

**Architecture:** Mỗi service công bố **view chỉ đọc** cho dữ liệu của mình trong schema Postgres `admin_read`, bằng migration của chính service đó. View là hợp đồng dữ liệu cho admin: chỉ chứa cột an toàn, không có secret hay PII nhạy cảm. Một **query engine** trong user-service (module admin, đã có sẵn `RequirePermission("ADMIN_VIEW_ALL")` + audit) đọc danh mục cột từ `information_schema`, nhận một `QuerySpec` JSON (dataset, nhóm theo, đo lường, lọc, sắp xếp), dựng SQL tham số hoá từ whitelist, chạy trong transaction `READ ONLY` với `SET LOCAL ROLE admin_reader` và `statement_timeout 5s`. Mọi màn admin (danh sách, chi tiết user, dashboard) đều dùng chung một endpoint `POST /admin/query`. Web tách khung sidebar/sub-header của `DashboardView` thành `WorkspaceShell`, rồi dựng `AdminWorkspaceView` mới trên khung đó.

**Tech Stack:** Go 1.26 + Fiber v2, pgx v5, golang-migrate; Next.js 14 + TanStack Query v5, Tailwind v4, lucide-react, HTML5 Drag and Drop gốc, biểu đồ SVG tự vẽ; Vitest; E2E Python (`services/asset-service/test/e2e`).

**Spec:** yêu cầu owner 03/11/2026: "tạo UI Admin có thể tái sử dụng Prova Workspace thành Prova Admin … quản lý user xem được job, xem được tài sản đăng của user … Dashboard theo kiểu query linh động kéo thả hoặc pick thì sẽ ra được dữ liệu mong muốn". Quyết định D1–D12 dưới đây chờ owner duyệt; ghi thành ADR-036 ở Task 1.

## Hiện trạng (đọc code 03/11)

| Chỗ | Đang có | Thiếu |
|---|---|---|
| Vào admin | `ClientLayout` view `admin` khi `currentUser.role === 'admin'`; `DashboardView` có `userRole === 'admin'` thì render `AdminWorkspaceView` | Admin không có sidebar như Workspace; khung sidebar nằm inline trong `DashboardView.tsx` (1414 dòng), lặp 3 lần cùng một markup nút |
| `AdminWorkspaceView.tsx` (1324 dòng) | 4 tab AI Verify / Slash / Reject / Dispute + Users + KYC | Toàn bộ trừ KYC là **mock**: `executeSimulatedTx` sinh tx hash ngẫu nhiên |
| `UserManagementView.tsx` | Bảng user | **Mock** (mảng user cứng), và đang hiện cho **mọi người** ở mục "Quản lý User (Admin)" trong sidebar client/freelancer (`DashboardView.tsx:561`) |
| `DisputeView.tsx` (1664 dòng) | Màn tranh chấp | Mock; dispute-service đã có route thật `/staff/*` nhưng chưa nối |
| `KycReviewView.tsx` | Duyệt KYC thật (`/admin/kyc`, quyền `KYC_REVIEW_ALL`) | — |
| user-service | `/admin/rbac/*` (gán/gỡ role) sau `RequirePermission("ADMIN_VIEW_ALL")` có audit; repo `SetBanned` và `RevokeAllForAccount` có sẵn; quyền `ADMIN_BAN_USER_ALL` đã seed | Không có route ban/unban, không có route liệt kê user/job/tài sản cho admin |
| Service khác | job-service `/moderation/jobs` (job bị flag + đóng job), asset-service `/moderation/assets`, escrow-service `/admin/payouts|refunds|orders/*` | Không có danh sách toàn hệ thống, không có thống kê |
| DB | Một database `freelance` cho mọi service (compose dev và prod); bảng ở `public` (user, asset) và schema `job.*`, `escrow.*`, `dispute.*`. Migration chạy user-service trước rồi các service khác | — |
| Web deps | Không có thư viện biểu đồ, không có thư viện kéo thả | — |

## Quyết định (chờ owner duyệt)

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Query engine đặt trong **user-service** (handler `admin_handler.go`, usecase `admin_query_usecase.go`), không tạo `admin-service` mới. Gateway đã chuyển `/admin/*` không khớp route nào về user-service (catch-all), chỉ thêm rate limit | Dùng lại `RequirePermission` + audit có sẵn; không thêm container (RAM, ADR-030), không thêm job CI. Tách thành service riêng khi admin cần tài nguyên riêng |
| D2 | Dữ liệu cho admin đi qua **view trong schema `admin_read`**, mỗi service tự định nghĩa view của bảng mình trong migration của mình. Engine chỉ đọc `admin_read`, không bao giờ đọc thẳng `job.*`, `escrow.*`… | Service vẫn sở hữu dữ liệu của mình, view là hợp đồng. Đổi/xoá cột mà view đang dùng thì migration fail, buộc sửa view cùng lúc. Giả định: mọi service chung một database (đúng ở compose dev và prod hiện tại). Nếu sau này tách DB thì view thành read-model nuôi bằng event |
| D3 | Ba lớp chặn: (1) cột/toán tử/hàm gộp chỉ lấy từ whitelist (danh mục `information_schema` + enum trong code), giá trị luôn là tham số `$n`; (2) transaction `READ ONLY` + `SET LOCAL ROLE admin_reader` (role `NOLOGIN` chỉ có `SELECT` trên `admin_read`); (3) `SET LOCAL statement_timeout = '5s'`, gateway 60 query/phút mỗi admin | Lỗi ở bộ dựng SQL cũng không đọc được bảng gốc hay ghi được gì |
| D4 | View **không** chứa: `password_hash`, `nonce`, `token_version`, TOTP, recovery code, khoá/OCR/số giấy tờ KYC, `doc_hashes`, `review_data`, payout account, email/IP mã hoá của người báo cáo, `description`/`deliverables`/`nda_articles` của job, cover letter, `price_avax_wei`, `dek_encrypted`. Email của user **có** trong view `users` (admin cần liên hệ) | Nguyên tắc bảo mật 2 trong CLAUDE.md; tôn trọng ADR-012 (nội dung job bảo mật) và ADR-033 (dữ liệu KYC) |
| D5 | `QuerySpec` chỉ trên **một dataset**, không join. Hai chế độ: *raw* (chọn cột, phân trang) và *aggregate* (≤ 3 nhóm theo, ≤ 5 đo lường). Hàm gộp: `count`, `count_distinct`, `sum`, `avg`, `min`, `max`. Nhóm thời gian: `day`, `week`, `month` theo giờ `Asia/Ho_Chi_Minh`. Lọc: `eq`, `neq`, `in`, `gt`, `gte`, `lt`, `lte`, `between`, `contains`, `has`, `is_null`, `not_null`, các điều kiện nối bằng AND | Đủ cho "đếm/tổng/trung bình theo X trong khoảng thời gian Y". Tên người ở các cột `*_id` web tự tra bằng một query `users … id in (…)`, nên không cần join |
| D6 | Mọi ô kết quả trả về dạng **chuỗi** (`expr::text`) hoặc `null`; web tự định dạng theo kiểu cột | Không mất độ chính xác của số tiền lớn (ADR-023: tiền là chuỗi số nguyên), không cần ánh xạ kiểu pgx |
| D7 | `sum`/`avg` trên cột tiền của dataset có cột `currency` bị **từ chối** (400) nếu spec không nhóm theo `currency` và cũng không lọc `currency eq` | Đơn hàng có cả `VND` (VietQR, tiền thật) và `AVAX_WEI` (ví demo Fuji, ADR-011): cộng chung ra số vô nghĩa |
| D8 | Biểu đồ: **không thêm dependency**. Tự vẽ SVG 4 loại: bảng, cột, đường, KPI. Đọc skill `dataviz` trước khi viết | CLAUDE.md: thêm dependency phải hỏi. Bốn loại này đủ cho dashboard. Nếu owner muốn nhiều loại hơn (pie, stacked, heatmap) thì đề xuất `recharts` ở ADR riêng |
| D9 | Kéo thả: **HTML5 Drag and Drop gốc**. Mọi thao tác kéo đều có đường thay thế bằng nút "+" (pick) và bàn phím | Không thêm `dnd-kit`. Kéo thả không dùng được trên màn cảm ứng và với trình đọc màn hình, nên phải có pick |
| D10 | Dashboard lưu trên server, bảng `admin_dashboards` (user-service), **dùng chung** cho mọi admin, ai có `ADMIN_VIEW_ALL` cũng sửa được, ghi đè theo lần lưu sau cùng. Server kiểm từng widget bằng chính bộ kiểm `QuerySpec`. Khi chưa có dashboard nào, web hiện mẫu "Tổng quan" viết sẵn trong code | Admin đổi máy không mất dashboard. Mẫu trong code để không phải seed DB |
| D11 | Khoá tài khoản: `POST /admin/users/:id/ban {reason, until?}` và `POST /admin/users/:id/unban`, quyền `ADMIN_BAN_USER_ALL` (đã seed). Ban gọi `SetBanned` + `RevokeAllForAccount` + audit `account.banned`. Không cho tự khoá mình, không cho khoá tài khoản có role `ADMIN`/`SUPER_ADMIN`. Access token đã cấp vẫn sống tối đa 15 phút (giống `HandleSuspendRequested`) | Dùng lại code đã có, không đụng job/tài sản/đơn hàng của người bị khoá |
| D12 | Web: tách khung sidebar + mobile tabs + sub-header của `DashboardView` thành `WorkspaceShell`; Workspace giữ nguyên giao diện. Prova Admin dùng cùng shell, sidebar: *Tổng quan* (Dashboard, Truy vấn) · *Quản lý* (Người dùng, Job, Tài sản, Đơn hàng & thanh toán, Tranh chấp & vi phạm, Duyệt KYC) · *Demo (mô phỏng)* (4 flow mock cũ, gắn nhãn demo). Xoá `UserManagementView.tsx` (mock) và mục "Quản lý User (Admin)" khỏi sidebar client/freelancer. Màn admin chỉ hiện khi `isAdmin(session)` (role `ADMIN` hoặc `SUPER_ADMIN`); server vẫn là nơi kiểm quyền | "Tái sử dụng Prova Workspace". Flow mock giữ lại có nhãn cho tới khi có plan nối `/staff/*` thật |

**Ngoài phạm vi:** join giữa các dataset; nối `DisputeView` với `/staff/*` của dispute-service (plan riêng); hành động admin khác ngoài khoá/mở khoá user và đóng job (dùng lại `POST /moderation/jobs/:id/close`); app Flutter; xuất CSV; phân quyền theo từng dashboard; dọn job/tài sản của người bị khoá.

## Global Constraints

- Nhánh mới `feature/prova-admin` **xếp chồng trên `feature/payment`** (worktree riêng): cần shadcn/ui + `DESIGN.md` (0c309eb, b5de8c8) và schema escrow của SePay, hai thứ chưa có trên `main`. Không commit gì vào `feature/payment`.
- Không thêm dependency nào (Go lẫn npm).
- Go: lỗi luôn wrap `fmt.Errorf("Type.Method: %w", err)`; tên test `TestUsecaseName_Scenario_ExpectedResult`; coverage usecase ≥ 80%. Test chạy trong container (AppControl chặn `go test` trên Windows): `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/<svc> -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...` — dưới đây gọi là **GOTEST(<svc>)**.
- Response theo envelope chuẩn `{success, data, error, meta}`; lỗi đầu vào 400 `VALIDATION_ERROR` kèm message nói rõ trường nào sai.
- Schema chỉ đổi qua migration golang-migrate, mỗi migration có `down`. Số migration lấy số kế tiếp lúc làm (dự kiến: user-service 0017, job-service 0014, asset-service 0008, escrow-service 0008, dispute-service 0007); plan ảnh (ADR-035) và plan bàn giao cũng thêm migration, vào trước thì dời số.
- Web: chuỗi song ngữ `t(lang, vn, en)`; tiền VND qua `formatVND`; id/hash `font-mono` + `CopyValue`; dùng lại `project-ui`, `marketplace/ui.tsx`, `components/ui` trước khi viết mới (`apps/web/DESIGN.md`).
- Không log giá trị lọc của query (có thể là email); audit chỉ ghi dataset và tên cột.
- Dừng sau mỗi Phần, báo test + E2E, chờ owner duyệt rồi mới làm Phần tiếp (memory `feedback-native-execution-phase-approval`). Không dùng subagent.

## Review Focus

1. **Tên cột/toán tử/hàm gộp/sort key giả mạo** (`"status; DROP TABLE"`, `"m9"`, `bucket: "year"`) và **giá trị sai kiểu** (`"abc"` cho cột uuid, `"2026-13-01"` cho cột thời gian): phải ra 400, không bao giờ 500 hay lọt vào SQL. Test ở Task 3.
2. **Cộng tiền khác loại tiền tệ** (đơn VND + đơn AVAX demo): bị từ chối theo D7; dashboard mẫu luôn lọc `currency = VND`. Test ở Task 3 và Task 12.
3. **Query nặng** (không lọc, `count_distinct` trên bảng lớn): hết 5 giây ra 400 `QUERY_TIMEOUT`, connection trả về pool, query sau chạy bình thường. Test ở Task 4.
4. **Lộ dữ liệu nhạy cảm qua view**: danh mục dataset không được có cột nào khớp `password|token|secret|nonce|totp|recovery|_key|ocr|doc_hash|review_data|_enc|ip_hash|cover_letter|description|dek`. Test ở Task 2 (E2E).
5. **Khoá nhầm/khoá quyền lực**: tự khoá mình hoặc khoá một `ADMIN` phải bị chặn; người bị khoá không refresh được token; mở khoá thì đăng nhập lại được. Test ở Task 5.

---

## Phần A — Backend: dữ liệu admin và query engine

### Task 1: ADR-036, schema `admin_read`, role `admin_reader`, view của user-service

**Files:**
- Create: `docs/decisions/036-prova-admin-query.md` (D1–D12, trạng thái Proposed)
- Create: `services/user-service/migrations/0017_admin_read.up.sql`, `0017_admin_read.down.sql`
- Modify: `CLAUDE.md` + `AGENTS.md` (một dòng trong "Kiến trúc → Database": *"Dữ liệu cho admin chỉ đi qua view `admin_read.*` do service sở hữu bảng định nghĩa (ADR-036)"* — owner duyệt dòng này)

**Interfaces:**
- Produces: schema `admin_read`; role `admin_reader` (NOLOGIN, được `GRANT` cho `CURRENT_USER`); `ALTER DEFAULT PRIVILEGES IN SCHEMA admin_read GRANT SELECT ON TABLES TO admin_reader` (view của service khác tạo sau tự có quyền đọc, không cần GRANT riêng); view `admin_read.users`, `admin_read.user_roles`, `admin_read.kyc_submissions`; bảng `admin_dashboards`.

- [ ] **Step 1: Viết migration up**
  - Tạo role trong khối `DO $$ … IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') …` (role là cấp cluster, chạy lại không lỗi); `GRANT USAGE ON SCHEMA admin_read TO admin_reader`.
  - `admin_read.users`: từ `accounts a LEFT JOIN profiles p ON p.id = a.id` — `id, username, email, display_name, status, is_banned, ban_reason, ban_until, roles` (`text[]`, gộp `roles.code` từ `account_roles` đang `is_active`), `kyc_status, country, rating_avg, rating_count, created_at, last_login_at, last_seen_at, onboarding_completed_at, deleted_at`.
  - `admin_read.user_roles`: `account_id, role, assigned_at` (chỉ dòng `is_active`).
  - `admin_read.kyc_submissions`: `id, profile_id, doc_type, status, reject_code, submitted_at, reviewed_at, reviewed_by`.
  - `admin_dashboards (id UUID PK DEFAULT gen_random_uuid(), name VARCHAR(100) NOT NULL, widgets JSONB NOT NULL DEFAULT '[]', created_by UUID NOT NULL REFERENCES accounts(id), created_at, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())` + index `created_by`.
- [ ] **Step 2: Viết migration down** (drop view, bảng, schema; `DROP ROLE` chỉ khi role không còn sở hữu gì — dùng `DROP OWNED BY admin_reader` trước).
- [ ] **Step 3: Kiểm** `make migrate-up` trên stack dev, rồi `migrate down 1` + `up`. Kỳ vọng: cả ba lần đều "no error"; `SET ROLE admin_reader; SELECT count(*) FROM admin_read.users;` chạy được, `SELECT * FROM accounts` bị `permission denied`.
- [ ] **Step 4: Viết ADR-036 + dòng CLAUDE.md/AGENTS.md, commit**

```bash
git commit -m "feat(user-service): admin_read schema, admin_reader role and user views (ADR-036)"
```

### Task 2: View `admin_read` của job, asset, escrow, dispute

**Files:**
- Create: `services/job-service/migrations/0014_admin_read.{up,down}.sql` — `jobs`, `proposals`, `contracts`
- Create: `services/asset-service/migrations/0008_admin_read.{up,down}.sql` — `assets`
- Create: `services/escrow-service/migrations/0008_admin_read.{up,down}.sql` — `orders`, `payouts`, `refunds`
- Create: `services/dispute-service/migrations/0007_admin_read.{up,down}.sql` — `cases`, `violation_reports`
- Create: `services/asset-service/test/e2e/e2e_admin.py` (theo khuôn `e2e_job.py`, đọc `README.md` cùng thư mục)

**Interfaces:**
- Produces: 9 view; cùng 3 view của Task 1 là **12 dataset**: `users, user_roles, kyc_submissions, jobs, proposals, contracts, assets, orders, payouts, refunds, cases, violation_reports`.

Mỗi file up bắt đầu bằng `CREATE SCHEMA IF NOT EXISTS admin_read;` (test DB riêng của từng service không chạy migration user-service) rồi `CREATE OR REPLACE VIEW`. Cột:

| View | Cột |
|---|---|
| `jobs` | `id, client_id, status, title, category, project_type, level, visibility, budget_type, budget_min_vnd, budget_max_vnd, duration_days, deadline, flagged` (`flagged_at IS NOT NULL`), `close_reason, published_at, closed_at, created_at, deleted_at` |
| `proposals` | `id, job_id, freelancer_id, price_vnd, days, status, client_status, created_at, withdrawn_at` |
| `contracts` | `id, job_id, client_id, freelancer_id, status, rights_kind, sent_at, signed_at, closed_at, created_at` |
| `assets` | `id, owner_id, title, category, asset_type, status, sale_status, price_vnd, license, detection_verdict, size_bytes, popularity, listed_at, created_at, deleted_at` |
| `orders` | `id, order_code, buyer_id, seller_id, asset_id, payment_rail, currency, amount, platform_fee, seller_net, status, funded_at, completed_at, created_at` |
| `payouts` | `id, order_id, kind, seller_id, currency, amount, status, executed_at, created_at` |
| `refunds` | `id, order_id, currency, amount, reason, status, executed_at, created_at` |
| `cases` | `id, case_no, kind, status, category, order_id, asset_id, opener_id, buyer_id, seller_id, currency, amount, assigned_to, sla_due_at, created_at, updated_at` |
| `violation_reports` | `id, case_id, asset_id, reporter_id, claim_type, is_rights_holder, email_verified` (`email_verified_at IS NOT NULL`), `created_at` |

- [ ] **Step 1: Viết E2E đỏ** trong `e2e_admin.py`: `check_catalog()` gọi `GET /api/v1/admin/datasets` bằng token admin, assert đủ 12 tên dataset trên, và **không** tên cột nào khớp regex của Review Focus 4.
- [ ] **Step 2: Chạy** trên stack E2E cô lập. Kỳ vọng: FAIL (route chưa có, sẽ xanh sau Task 4).
- [ ] **Step 3: Viết 4 cặp migration** theo bảng trên; down chỉ `DROP VIEW IF EXISTS` của service đó.
- [ ] **Step 4: Kiểm** `make migrate-up` + `down 1`/`up` từng service. Kỳ vọng: không lỗi; `SET ROLE admin_reader; SELECT count(*) FROM admin_read.orders;` chạy được (default privileges của Task 1 đã cấp quyền).
- [ ] **Step 5: Commit** (một commit mỗi service, scope là tên service).

### Task 3: Bộ kiểm và dựng SQL của `QuerySpec`

**Files:**
- Create: `services/user-service/internal/entity/admin_query.go`
- Create: `services/user-service/internal/usecase/admin_query_build.go`
- Test: `services/user-service/internal/usecase/admin_query_build_test.go`

**Interfaces:**
- Produces (entity, JSON tag snake_case như tên field):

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
- Produces: `func ColumnTypeOf(pgDataType string) entity.ColumnType` — `smallint|integer|bigint|numeric|real|double precision` → number; `uuid` → id; `timestamp*|date` → time; `boolean` → bool; `ARRAY` → array; còn lại → text.

Quy tắc (mọi vi phạm ⇒ `ErrInvalidQuery`):
- Cột phải có trong `ds`; định danh chỉ ra SQL qua `pgx.Identifier{name}.Sanitize()`; bảng luôn là `admin_read.<ds.Name>`.
- Giới hạn: `Columns` ≤ 30, `Dimensions` ≤ 3, `Measures` ≤ 5, `Filters` ≤ 10, `Values` ≤ 100 mỗi filter. `Limit` mặc định 100, tối đa 1000 (raw) / 500 (aggregate); `Offset` ≤ 100000. Có `Dimensions` mà không có `Measures` ⇒ lỗi.
- Hàm gộp theo kiểu: `sum|avg` chỉ number; `min|max` number/time; `count` không cột; `count_distinct` mọi kiểu. Bucket chỉ cho time: `date_trunc('<bucket>', col AT TIME ZONE 'Asia/Ho_Chi_Minh')`.
- Toán tử theo kiểu: `eq|neq|in` mọi kiểu trừ array; `gt|gte|lt|lte|between` (đúng 2 giá trị) number/time; `contains` text, sinh `col ILIKE '%' || $n || '%' ESCAPE '\'` với `\`, `%`, `_` trong giá trị đã được escape; `has` array (`$n = ANY(col)`); `is_null|not_null` không giá trị. Giá trị ép kiểu bằng cast tham số: number `$n::numeric` (kiểm trước bằng `strconv.ParseFloat`), id `$n::uuid` (kiểm `uuid.Parse`), time `$n::timestamptz` (nhận RFC3339 hoặc `YYYY-MM-DD`), bool `$n::boolean` (`true|false`).
- D7: `sum|avg` trên dataset có cột `currency` mà spec không có dimension `currency` và không có filter `currency eq` ⇒ lỗi `"group or filter by currency before summing money"`.
- Mỗi biểu thức SELECT bọc `(...)::text AS "d0"/"m0"/<tên cột>`; `ORDER BY` dùng **biểu thức gốc** (không dùng số thứ tự cột vì cột ra đã là text); aggregate mode `GROUP BY` biểu thức dimension. Không có `Sort` thì: aggregate sắp theo `d0` tăng dần nếu là time, ngược lại `m0` giảm dần; raw sắp theo `created_at` giảm dần nếu có. Lấy `LIMIT Limit+1` để biết `Truncated`.

- [ ] **Step 1: Viết test bảng** `TestBuildQuery_*`, tối thiểu:
  - `_RawDefault_SelectsAllColumnsOrderedByCreatedAt`: SQL chứa `FROM admin_read."jobs"` và `ORDER BY "created_at" DESC`, `LIMIT 101`.
  - `_CountJobsByStatus_GroupsAndCasts`: `{Dimensions:[{status}], Measures:[{count}]}` → SQL có `GROUP BY "status"`, `count(*)::text`, cols `[{Key:"d0",…},{Key:"m0",Agg:"count"}]`.
  - `_MonthBucket_UsesVietnamTime`: chứa `date_trunc('month', "created_at" AT TIME ZONE 'Asia/Ho_Chi_Minh')`.
  - `_UnknownColumn_Invalid`, `_InjectedColumnName_Invalid` (`"status; DROP TABLE x"`), `_UnknownSortKey_Invalid` (`"m9"`), `_YearBucket_Invalid`, `_SumOnText_Invalid`, `_ContainsOnNumber_Invalid`, `_BadUUIDValue_Invalid` (`"abc"`), `_BadDate_Invalid` (`"2026-13-01"`), `_BetweenOneValue_Invalid`, `_TooManyDimensions_Invalid`, `_LimitAboveMax_Invalid`: đều `errors.Is(err, ErrInvalidQuery)`.
  - `_ContainsEscapesWildcards`: giá trị `"50%_x"` ra args `["50\%\_x"]`.
  - `_SumAmountWithoutCurrency_Invalid` và `_SumAmountFilteredVND_OK`, `_SumAmountGroupedByCurrency_OK` (dataset `orders`).
  - `_ValuesAreParameters`: với filter `eq "x' OR 1=1"`, chuỗi SQL không chứa `OR 1=1`, args chứa nguyên giá trị.
- [ ] **Step 2: GOTEST(user-service) `-run TestBuildQuery`.** Kỳ vọng: FAIL biên dịch.
- [ ] **Step 3: Viết `BuildQuery` và `ColumnTypeOf`.**
- [ ] **Step 4: GOTEST(user-service) `-run TestBuildQuery -cover`.** Kỳ vọng: PASS, file build ≥ 90%.
- [ ] **Step 5: Commit** `feat(user-service): admin QuerySpec validation and SQL builder`

### Task 4: Repository, usecase, route `/admin/datasets`, `/admin/query`, `/admin/dashboards`

**Files:**
- Create: `services/user-service/internal/repository/admin_repository.go`
- Create: `services/user-service/internal/usecase/admin_query_usecase.go` (+ `_test.go`)
- Create: `services/user-service/internal/handler/admin_handler.go` (+ `_test.go`)
- Modify: `services/user-service/main.go` (wire, dùng `requireAuth, requireAdmin` như `NewRBACHandler`)
- Modify: `services/api-gateway/internal/proxy/proxy.go` + test: `api.Post("/admin/query", cfg.RequireAuth, perAccountLimit(60), user)` đặt trước catch-all
- Modify: `services/asset-service/test/e2e/e2e_admin.py`

**Interfaces:**
- Consumes: `BuildQuery`, `ColumnTypeOf`, `ErrInvalidQuery` (Task 3).
- Produces (repository `AdminRepository`):
  - `LoadCatalog(ctx) ([]entity.Dataset, error)` — `information_schema.columns WHERE table_schema = 'admin_read'` theo `table_name, ordinal_position`.
  - `RunQuery(ctx, sql string, args []any) ([][]*string, error)` — `BEGIN READ ONLY`, `SET LOCAL ROLE admin_reader`, `SET LOCAL statement_timeout = '5s'`, rollback luôn; lỗi Postgres `57014` ⇒ `ErrQueryTimeout`.
  - `ListDashboards`, `GetDashboard(id)`, `CreateDashboard(name, widgets json.RawMessage, by uuid.UUID)`, `UpdateDashboard(id, name, widgets)`, `DeleteDashboard(id)`; không thấy ⇒ `ErrNotFound`.
- Produces (usecase `AdminQueryUsecase`): `Datasets(ctx) ([]entity.Dataset, error)` (cache 5 phút; `// ponytail: cache theo process, view mới hiện sau ≤5 phút`), `Run(ctx, spec) (entity.QueryResult, error)` (dataset lạ ⇒ nạp lại catalog một lần rồi mới `ErrInvalidQuery`), `SaveDashboard(ctx, id *uuid.UUID, name string, widgets []entity.Widget, by uuid.UUID)`, với `type Widget struct { ID, Title, Viz string; Size int; Query QuerySpec }` — kiểm `name` 1–100 ký tự, ≤ 24 widget, `Viz ∈ {table,bar,line,kpi}`, `Size ∈ {1,2,3}`, mỗi `Query` qua `BuildQuery`.
- Produces (HTTP, dưới `/api/v1`, mọi route sau `requireAuth` + `RequirePermission("ADMIN_VIEW_ALL", Action: "ADMIN_ACCESS")`):
  - `GET /admin/datasets` → `{datasets: Dataset[]}`
  - `POST /admin/query` body `QuerySpec` → `QueryResult`; `ErrInvalidQuery` ⇒ 400 `VALIDATION_ERROR`; `ErrQueryTimeout` ⇒ 400 `QUERY_TIMEOUT` ("thu hẹp bộ lọc hoặc khoảng thời gian"). Audit metadata chỉ `{dataset, columns}`.
  - `GET /admin/dashboards` → `{dashboards: [{id,name,widgets,updated_at}]}`; `POST /admin/dashboards` → 201; `PUT /admin/dashboards/:id` → 200; `DELETE /admin/dashboards/:id` → 200; id lạ ⇒ 404.

- [ ] **Step 1: Viết test đỏ**
  - usecase (repo giả): `TestAdminQueryUsecase_Run_UnknownDatasetReloadsCatalogOnce`, `_Run_TimeoutMapsToErrQueryTimeout`, `TestAdminQueryUsecase_SaveDashboard_RejectsInvalidWidgetQuery`, `_SaveDashboard_Rejects25Widgets`.
  - handler: `TestAdminHandler_Query_NonAdmin_403`, `_Query_InvalidSpec_400`, `_Query_OK_ReturnsEnvelope`.
  - integration (test DB, theo khuôn integration test sẵn có của user-service): `TestAdminRepository_RunQuery_CannotReadBaseTable` (`SELECT * FROM accounts` ⇒ lỗi permission), `_RunQuery_CannotWrite`, `_RunQuery_SleepTimesOut` (`SELECT pg_sleep(6)` ⇒ `ErrQueryTimeout`, ngay sau đó `SELECT 1` chạy được).
  - gateway: `/admin/query` lần thứ 61 trong một phút ⇒ 429.
  - E2E `e2e_admin.py`: user thường ⇒ 403; admin đếm `jobs` theo `status` khớp số job seed; filter `contains "%"` không trả mọi dòng; spec có cột giả ⇒ 400.
- [ ] **Step 2: GOTEST(user-service) + GOTEST(api-gateway).** Kỳ vọng: FAIL.
- [ ] **Step 3: Viết repository, usecase, handler, wiring, route gateway.**
- [ ] **Step 4: GOTEST(user-service) `-cover`, GOTEST(api-gateway), E2E `check_catalog` + phần query.** Kỳ vọng: PASS, usecase ≥ 80%, E2E Task 2 giờ xanh.
- [ ] **Step 5: Commit** `feat(user-service): admin query, datasets and dashboards endpoints` + `feat(api-gateway): rate limit admin query`

### Task 5: Khoá / mở khoá tài khoản

**Files:**
- Create: `services/user-service/internal/usecase/admin_user_usecase.go` (+ `_test.go`)
- Modify: `services/user-service/internal/handler/admin_handler.go`, `main.go` (guard riêng `RequirePermission("ADMIN_BAN_USER_ALL", Action: "ADMIN_BAN_USER")`)
- Modify: `services/asset-service/test/e2e/e2e_admin.py`

**Interfaces:**
- Consumes: `accounts.SetBanned`, `accounts.GetByID`, `refresh.RevokeAllForAccount`, `rbac` (đọc role của tài khoản đích), `enqueueAudit` như `suspend_usecase.go`.
- Produces: `func (u *AdminUserUsecase) Ban(ctx, actor, target uuid.UUID, reason string, until *time.Time) error`, `Unban(ctx, actor, target uuid.UUID) error`; lỗi `ErrCannotBanSelf`, `ErrProtectedAccount`, `ErrNotFound`. HTTP: `POST /admin/users/:id/ban {reason (1–500 ký tự), until? (RFC3339, phải ở tương lai)}`, `POST /admin/users/:id/unban` → 200 `{account_id, is_banned}`; tự khoá ⇒ 400 `CANNOT_BAN_SELF`; đích có role `ADMIN`/`SUPER_ADMIN` ⇒ 403 `PROTECTED_ACCOUNT`; id lạ ⇒ 404. Lặp lại ban/unban là idempotent.

- [ ] **Step 1: Viết test đỏ:** `TestAdminUserUsecase_Ban_RevokesRefreshTokensAndAudits`, `_Ban_Self_ErrCannotBanSelf`, `_Ban_AdminTarget_ErrProtectedAccount`, `_Ban_UnknownAccount_ErrNotFound`, `_Unban_ClearsBan`; handler `_Ban_PastUntil_400`, `_Ban_EmptyReason_400`; E2E: admin ban user B ⇒ refresh của B trả 401; unban ⇒ B đăng nhập lại được; ban chính mình ⇒ 400.
- [ ] **Step 2: GOTEST(user-service).** Kỳ vọng: FAIL.
- [ ] **Step 3: Viết usecase + route.**
- [ ] **Step 4: GOTEST(user-service) `-cover` + E2E `e2e_admin.py` toàn bộ.** Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(user-service): admin ban and unban accounts`

**⏸ Dừng Phần A:** báo kết quả GOTEST, coverage, E2E; chờ owner duyệt.

---

## Phần B — Prova Admin dùng lại khung Workspace

### Task 6: Tách `WorkspaceShell` khỏi `DashboardView`

**Files:**
- Create: `apps/web/app/components/workspace/WorkspaceShell.tsx` (+ `WorkspaceShell.test.tsx`)
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` (sidebar, mobile tabs, sub-header chuyển sang shell; bỏ mục `user-management` ở `:561`)
- Modify: `apps/web/app/components/workspace/DashboardView.test.tsx` nếu cần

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

Markup, class, thuộc tính `data-workspace-surface` của shell giữ **y hệt** markup hiện tại trong `DashboardView` (đây là refactor, không đổi giao diện).

- [ ] **Step 1: Viết test đỏ** `WorkspaceShell.test.tsx`: render 2 group, nút active có `bg-brand-cobalt`, bấm item gọi `onSelect(id)`, group có `title` hiện tiêu đề, badge hiện số; `data-workspace-page` đúng giá trị `page`.
- [ ] **Step 2:** `cd apps/web && npx vitest run app/components/workspace/WorkspaceShell.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết shell, chuyển `DashboardView` sang dùng shell, bỏ mục `user-management`.**
- [ ] **Step 4:** `npx vitest run app/components/workspace` + `npm run typecheck`. Kỳ vọng: PASS, test `DashboardView` cũ không phải sửa assertion về giao diện.
- [ ] **Step 5: Commit** `refactor(web): extract WorkspaceShell from DashboardView`

### Task 7: `AdminWorkspaceView` mới trên shell

**Files:**
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (viết lại: shell + điều hướng tab)
- Create: `apps/web/app/components/admin/AdminDemoFlows.tsx` (chuyển nguyên 4 flow mock cũ vào đây, thêm băng "Demo — mô phỏng, không gửi giao dịch thật")
- Delete: `apps/web/app/components/admin/UserManagementView.tsx`
- Modify: `apps/web/lib/session.ts` (`isAdmin`), `apps/web/lib/nav.ts` (+ tham số `user`), `apps/web/lib/nav.test.ts`
- Test: `apps/web/app/components/admin/AdminWorkspaceView.test.tsx`

**Interfaces:**
- Produces: `export function isAdmin(s: Session | null): boolean` (role `ADMIN` hoặc `SUPER_ADMIN`). Tab id: `admin-dashboard` (mặc định), `admin-query`, `admin-users`, `admin-user` (chi tiết, `?user=<uuid>`), `admin-jobs`, `admin-assets`, `admin-orders`, `admin-cases`, `kyc-review`, `demo-flows`. Tab đọc/ghi qua `readNav`/`writeNav` như Workspace; `dashboardHref(tab, 'admin')` dùng được.
- Các tab của Phần C/D tạm render `EmptyState` "Đang xây dựng" cho tới task của chúng.

- [ ] **Step 1: Viết test đỏ:** sidebar có 3 group đúng tên VN/EN; mặc định mở `admin-dashboard`; `?tab=kyc-review` mở `KycReviewView`; tab `demo-flows` có nhãn demo; `readNav` đọc được `user`.
- [ ] **Step 2:** `npx vitest run app/components/admin lib/nav.test.ts`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.** Sub-header ghi "Prova Admin"; `roleLabel` = `ADMIN`.
- [ ] **Step 4:** `npx vitest run` toàn bộ + `npm run typecheck` + `npm run lint`. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): Prova Admin shell reusing WorkspaceShell`

**⏸ Dừng Phần B:** owner xem giao diện Workspace (không đổi) và Prova Admin (sidebar mới) trên `npm run dev`.

---

## Phần C — Màn quản lý

### Task 8: `lib/adminQuery.ts` — client cho query engine

**Files:**
- Create: `apps/web/lib/adminQuery.ts`, `apps/web/lib/adminQuery.test.ts`

**Interfaces:**
- Consumes: `api`, `errorMessage` từ `lib/api.ts`; `formatVND` từ `lib/format.ts`.
- Produces: kiểu TS khớp 1-1 entity Go của Task 3/4 (`ColumnType`, `Dataset`, `QuerySpec`, `QueryResult`, `Widget`, `Dashboard`), và:
  - `useDatasets()` — `staleTime` 5 phút.
  - `useAdminQuery(spec: QuerySpec | null)` — key `['admin-query', spec]`, `placeholderData: keepPreviousData`, không chạy khi `spec` null.
  - `useUserNames(ids: string[]): Map<string, string>` — một query `users` cột `id, display_name, username`, filter `id in`, gom ≤ 100 id mỗi lần.
  - `useDashboards()`, `saveDashboard(d)`, `deleteDashboard(id)`, `banUser(id, reason, until?)`, `unbanUser(id)`.
  - `datasetLabel(name, lang)`, `columnLabel(dataset, column, lang)` — bảng nhãn VN/EN cho 12 dataset; thiếu nhãn thì trả tên gốc.
  - `formatCell(col: ResultColumn, value: string | null, lang): string` — `null` ⇒ `—`; cột tên kết thúc `_vnd` ⇒ `formatVND`; `amount|platform_fee|seller_net` chỉ format VND khi dòng có `currency = VND` (hàm nhận thêm `row` để đọc), `AVAX_WEI` ⇒ gắn "(demo)"; time ⇒ ngày giờ VN; bool ⇒ Có/Không.
  - `ADMIN_LIST_PRESETS: Record<'users'|'jobs'|'assets'|'orders'|'cases', { dataset: string; columns: string[]; search: string; filters: { label: [string, string]; filter: Filter }[] }>` — dùng ở Task 9–10. `users`: tìm theo `email`; chip "Đang hoạt động / Bị khoá / Đã xoá". `jobs`: tìm `title`; chip theo `status` + "Bị gắn cờ". `assets`: tìm `title`; chip `sale_status`. `orders`: tìm `order_code`; chip `status` + "Chỉ VietQR". `cases`: tìm `case_no`; chip `kind`.

- [ ] **Step 1: Viết test đỏ:** `formatCell` (VND, AVAX demo, null, bool, ngày); `columnLabel` fallback; `useUserNames` gọi `/admin/query` đúng một lần cho 3 id (mock `api`).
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
- Consumes: Task 8.
- Produces:
  - `DataTable({ result, dataset, lang, sort, onSort, onRowClick?, userNames? })` — header bấm để đổi sort (`aria-sort`), ô cột `*_id` trỏ tới user hiện tên từ `userNames` và là link mở `admin-user`; id khác `font-mono` rút gọn + `CopyValue`; có loading (`Shimmer`), lỗi có nút thử lại (`ErrorBox`), rỗng (`EmptyState`).
  - `EntityListView({ preset, lang, extraFilters?: Filter[], onOpenUser, onRowClick? })` — ô tìm (debounce 300ms, `contains`), chip lọc (`FilterTabs`), phân trang 50 dòng (nút trước/sau, dùng `Truncated`), sort bằng header.
  - `UserDetailView({ userId, lang, onOpenUser })` — đầu trang: tên, email, username, trạng thái, role, KYC, ngày tạo, đăng nhập cuối; nút **Khoá** (dialog `Dialog` + `DIALOG_BTN`: lý do bắt buộc, `DateField` hạn tuỳ chọn) / **Mở khoá**; nút ẩn với tài khoản `ADMIN`. Tab (`FilterTabs`): *Job đã đăng* (`jobs client_id`), *Đề xuất* (`proposals freelancer_id`), *Hợp đồng* (`contracts` hai danh sách: là client / là freelancer), *Tài sản* (`assets owner_id`), *Đơn hàng* (`orders` mua / bán), *Tranh chấp* (`cases` là người mua / người bán), *KYC* (`kyc_submissions profile_id`). Mỗi tab là một `EntityListView` với `extraFilters`; trên thanh tab hiện số đếm từ một query `count` mỗi dataset.

- [ ] **Step 1: Viết test đỏ:** `DataTable` bấm header đổi `onSort`, ô `client_id` hiện tên và gọi `onOpenUser`; `EntityListView` gõ tìm ra spec có `contains` sau debounce, chip đổi filter, trang 2 có `offset: 50`; `UserDetailView` khoá: lý do rỗng không gửi được, gửi đúng `banUser`, thành công thì trạng thái đổi sang "Bị khoá"; tài khoản ADMIN không có nút khoá; tab *Tài sản* gửi filter `owner_id eq <userId>`.
- [ ] **Step 2:** `npx vitest run app/components/admin`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** chạy lại + `npm run typecheck`. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin user list and user detail`

### Task 10: Danh sách Job, Tài sản, Đơn hàng, Tranh chấp

**Files:**
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx` (4 tab dùng `EntityListView` với preset tương ứng)
- Create: `apps/web/app/components/admin/RowDrawer.tsx` (+ test) — bấm dòng mở panel bên phải hiện mọi cột của dòng đó (nhãn + `formatCell`)

**Interfaces:**
- Consumes: `EntityListView`, `ADMIN_LIST_PRESETS`, `closeJob` sẵn có trong `lib/jobs.ts` (route `POST /moderation/jobs/:id/close`; kiểm tên hàm thật trước khi dùng, chưa có thì thêm cạnh các hàm moderation khác).
- Produces: `RowDrawer({ dataset, row, columns, lang, onClose, actions? })`; với job đang `OPEN`: nút **Đóng job** (lý do bắt buộc) gọi route moderation, xong thì invalidate `['admin-query']`.

- [ ] **Step 1: Viết test đỏ:** `RowDrawer` hiện đủ cột có nhãn, Esc đóng (`useDialogFocus`); job `OPEN` có nút đóng, job `CLOSED` không có.
- [ ] **Step 2:** `npx vitest run app/components/admin/RowDrawer.test.tsx`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** `npx vitest run` toàn bộ + typecheck. Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin job, asset, order and case lists`

**⏸ Dừng Phần C:** UAT trên stack dev với dữ liệu seed: tìm user → mở chi tiết → thấy job/tài sản/đơn của user đó → khoá → user bị đá ra sau khi access token hết hạn → mở khoá.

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
- Phải: 4 ô thả *Nhóm theo*, *Đo lường*, *Lọc*, *Cột (chế độ bảng)*. `onDragOver` chỉ `preventDefault` khi trường hợp lệ cho ô đó (vd. cột text không thả vào Đo lường với `sum`); ô hợp lệ sáng viền cobalt khi kéo qua.
- Mặc định khi thả: Đo lường — number ⇒ `sum`, còn lại ⇒ `count_distinct`; nút "Đếm số dòng" thêm `count`. Nhóm theo cột time ⇒ bucket `month`. Mỗi chip trong ô có menu đổi hàm gộp/bucket, nút xoá có `aria-label`.
- Chip lọc mở editor tại chỗ: toán tử hợp lệ theo kiểu, ô nhập theo kiểu (`DateField` cho time, số, text, Có/Không, nhiều giá trị cho `in`).
- Đổi spec ⇒ `onChange`; tab `admin-query` chạy query sau 400ms debounce, hiện lỗi 400 của server ngay dưới builder (`ErrorBox`), kết quả hiện bằng `defaultViz` (Task 12 thêm biểu đồ; trước đó là `DataTable`).

- [ ] **Step 1: Viết test đỏ:** thả (giả lập `dragstart`/`drop` với `dataTransfer`) trường `status` vào *Nhóm theo* ⇒ spec có dimension `status`; pick "+ → Đo lường" trên `budget_max_vnd` ⇒ measure `sum`; text không có lựa chọn `sum`; thêm lọc `created_at between` ⇒ 2 giá trị; xoá chip bằng bàn phím (Enter trên nút xoá); `defaultViz` 4 trường hợp; đổi dataset xoá spec cũ.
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
- Consumes: `useAdminQuery`, `useDashboards`, `saveDashboard`, `QueryBuilder`, `defaultViz`, `formatCell`.
- Produces:
  - `AdminChart({ viz, result, lang })` — `kpi`: số lớn + nhãn measure; `bar`: cột ngang, ≤ 30 nhóm (nhiều hơn thì "và N nhóm khác" + gợi ý xem bảng); `line`: trục thời gian theo `d0`, một đường mỗi measure (≤ 5); `table`: `DataTable`. Mọi biểu đồ có `role="img"` + `aria-label` mô tả, `<title>` mỗi điểm làm tooltip, nút "Xem bảng". Màu, trục, lưới theo skill `dataviz` (**đọc skill trước khi viết dòng chart đầu tiên**) và token `DESIGN.md`, đủ light/dark.
  - `AdminDashboardView({ lang, onEditWidget })` — chọn dashboard (select + "Tạo mới" + "Xoá" có xác nhận); lưới `grid-cols-1 lg:grid-cols-3`, widget chiếm `Size` cột; mỗi widget tự chạy query của nó, có trạng thái loading/lỗi riêng (một widget lỗi không làm hỏng cả trang). Chế độ *Sửa*: kéo thả đổi thứ tự (HTML5 DnD; kèm nút ↑/↓), đổi cỡ S/M/L, đổi tên, xoá, "Sửa truy vấn" mở `admin-query` với spec của widget; *Lưu* gọi `saveDashboard`.
  - `export const OVERVIEW_TEMPLATE: Widget[]` — mẫu khi chưa có dashboard nào: KPI tổng user (`users`, `count`, lọc `deleted_at is_null`); user mới theo tuần (line, `created_at` week); job theo trạng thái (bar); tài sản theo `sale_status` (bar); doanh thu đơn hoàn tất theo tháng (line, `orders`, `sum amount`, lọc `status eq COMPLETED` **và `currency eq VND`**); tranh chấp theo `kind` (bar). Nút "Lưu mẫu này thành dashboard".

- [ ] **Step 1: Viết test đỏ:** `AdminChart` `kpi` hiện số đã format; `bar` với 35 nhóm vẽ 30 cột + dòng "và 5 nhóm khác"; `line` có `aria-label`; widget lỗi hiện `ErrorBox` trong khi widget khác vẫn hiện; chế độ sửa: nút ↓ đổi thứ tự, *Lưu* gửi `widgets` đúng thứ tự mới; chưa có dashboard thì hiện `OVERVIEW_TEMPLATE`; mọi query trong `OVERVIEW_TEMPLATE` có `currency eq VND` khi `sum amount`.
- [ ] **Step 2:** `npx vitest run app/components/admin`. Kỳ vọng: FAIL.
- [ ] **Step 3: Viết.**
- [ ] **Step 4:** `npx vitest run` toàn bộ + `npm run typecheck` + `npm run lint` + `npm run build` (dừng `next dev` trước). Kỳ vọng: PASS.
- [ ] **Step 5: Commit** `feat(web): admin dashboards with SVG charts`

### Task 13: E2E dashboard + HANDOVER

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_admin.py` (thêm: tạo dashboard có 1 widget hợp lệ ⇒ 201; widget có query sai ⇒ 400; sửa ⇒ 200; xoá ⇒ 200; mọi query trong `OVERVIEW_TEMPLATE` — copy JSON vào script — chạy ra 200)
- Create: `docs/admin/HANDOVER.md` (ngắn: nguyên tắc không phá — chỉ đọc qua `admin_read`, view không chứa cột ở D4, sửa cột bảng thì sửa view; "thêm một dataset" = thêm view trong migration của service sở hữu + nhãn trong `lib/adminQuery.ts`; bẫy: số migration, cache catalog 5 phút)
- Modify: `docs/decisions/036-prova-admin-query.md` (ghi kết quả, giữ Proposed tới khi owner duyệt)

- [ ] **Step 1:** viết phần E2E mới, chạy trên stack E2E cô lập. Kỳ vọng: xanh, tổng số E2E các file cũ không giảm.
- [ ] **Step 2:** viết HANDOVER, chạy `graphify update .`.
- [ ] **Step 3: Commit** `test(user-service): e2e admin dashboards` + `docs: Prova Admin handover`

**⏸ Dừng Phần D:** UAT: kéo `status` của `jobs` vào *Nhóm theo* ra biểu đồ cột; kéo `created_at` (tháng) + đo `count` ra biểu đồ đường; lưu vào dashboard; admin thứ hai mở thấy cùng dashboard.
