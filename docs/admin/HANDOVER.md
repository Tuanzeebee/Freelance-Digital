# Prova Admin: Handover

> **Trạng thái (04/11/2026):** code và kiểm chứng XONG trên nhánh `feature/admin` (Phần A–D của [plan](../superpowers/plans/2026-11-03-prova-admin.md)). Owner duyệt cả bốn phần, [ADR-036](../decisions/036-prova-admin-query.md) **Accepted** ngày 04/11/2026. Nhánh mở PR vào `feature/media-images`. Sửa dòng này mỗi khi xong một phần.
> **Đọc file này trước** khi sửa view `admin_read.*`, query engine trong user-service, khoá/mở khoá tài khoản, hay màn Prova Admin trên web, dù người sửa là người hay AI.
> Tài liệu liên quan: [ADR-036](../decisions/036-prova-admin-query.md) (D1–D12, phần nào xung đột thì ADR thắng), [plan](../superpowers/plans/2026-11-03-prova-admin.md), E2E [`e2e_admin.py`](../../services/asset-service/test/e2e/README.md).

---

## 1. Nguyên tắc không được phá

1. **Admin chỉ đọc dữ liệu qua view `admin_read.*`.** Engine chạy mỗi query trong transaction `READ ONLY`, `SET LOCAL ROLE admin_reader` (role `NOLOGIN`, chỉ có `SELECT` trên các view), `statement_timeout = 5s`, `TimeZone = Asia/Ho_Chi_Minh`. Không bao giờ cho engine đọc thẳng `job.*`, `escrow.*`, `accounts`…
2. **View không chứa cột nhạy cảm** (ADR-036 D4): mật khẩu, nonce, `token_version`, TOTP, recovery code, khoá/OCR/số giấy tờ KYC, `doc_hashes`, `review_data`, tài khoản nhận tiền, email/IP mã hoá của người báo cáo, `description`/`deliverables`/`nda_articles` của job, cover letter, `price_avax_wei`, `dek_encrypted`. `e2e_admin.py` có regex chặn các tên này.
3. **`jobs.title` bị che với job không `public`:** `CASE WHEN visibility = 'public' THEN title END`. Web hiện "🔒 Job bảo mật". Đừng "sửa" thành `title` trần.
4. **Mỗi migration tự GRANT view của mình** (khối `DO` có điều kiện role tồn tại). user-service `0017` còn `GRANT SELECT ON ALL TABLES IN SCHEMA admin_read` để phủ các view tạo trước khi role có.
5. **Migration down chỉ xoá view của service đó.** Không `DROP SCHEMA admin_read`, không `DROP ROLE admin_reader`, không `CASCADE`: schema và role là của chung.
6. **Giá trị lọc luôn là tham số `$n`;** cột, toán tử, hàm gộp chỉ lấy từ whitelist (catalog `information_schema` + enum trong code). Tên cột đi qua `pgx.Identifier.Sanitize()`.
7. **Không cộng tiền khác tiền tệ** (D7): `sum/avg/min/max` trên `amount`/`platform_fee`/`seller_net` của dataset có `currency` bị 400, trừ khi nhóm theo `currency` hoặc lọc đúng một tiền tệ. Web tự thêm *Nhóm theo Tiền tệ*, và biểu đồ tách mỗi tiền tệ thành một hình riêng (không chung trục).
8. **Audit chỉ ghi dataset và tên cột**, không ghi giá trị lọc (có thể là email).
9. **Route admin đăng ký từng cái kèm guard**, không bao giờ `Group("/admin", guards...)`: Fiber sẽ gắn guard lên mọi `/admin/*`, kể cả `/admin/kyc` (quyền `KYC_REVIEW_ALL`).
10. **Khoá tài khoản chỉ với user thường** (mọi role thuộc `{GUEST, CLIENT, FREELANCER, BOTH}`), không tự khoá mình. Mọi chỗ đọc trạng thái khoá dùng `accountIsBanned(acct, now)`, không đọc `acct.IsBanned` trần.
11. **Dashboard sửa theo `version`:** `PUT` gửi `version` đang giữ, sai thì 409 `DASHBOARD_CONFLICT`. Web không có nút ghi đè. Đang có thay đổi chưa lưu thì rời tab hay đóng trang đều được hỏi lại; "Sửa truy vấn" bị khoá tới khi lưu hoặc huỷ.
12. **Web: `isAdmin(session)` (`lib/session.ts`) là nơi duy nhất quyết định ai vào Prova Admin.** Ẩn nút theo `permissions` chỉ là giao diện; server luôn kiểm quyền thật.

## 2. Bản đồ code

| Muốn sửa | Mở file |
|---|---|
| View của user-service (`users`, `user_roles`, `kyc_submissions`) + bảng `admin_dashboards` | `services/user-service/migrations/0017_admin_read.{up,down}.sql` |
| View job/proposal/contract | `services/job-service/migrations/0017_admin_read.*` |
| View asset | `services/asset-service/migrations/0009_admin_read.*` |
| View order/payout/refund | `services/escrow-service/migrations/0012_admin_read.*` |
| View case/violation report | `services/dispute-service/migrations/0007_admin_read.*` |
| Kiểu `QuerySpec`, kết quả, widget | `services/user-service/internal/entity/admin_query.go` (web: `apps/web/lib/adminQuery.ts`, giữ khớp 1-1) |
| Dựng SQL, giới hạn, toán tử theo kiểu, D7 | `services/user-service/internal/usecase/admin_query_build.go` |
| Catalog (cache 5 phút), chạy lô, lưu dashboard | `services/user-service/internal/usecase/admin_query_usecase.go` |
| Transaction chỉ đọc, phân loại lỗi `57014`/`22xxx`, CRUD dashboard | `services/user-service/internal/repository/admin_repository.go` |
| Khoá/mở khoá | `internal/usecase/admin_user_usecase.go`, `internal/usecase/ban.go` (`accountIsBanned`) |
| Route + audit `ADMIN_QUERY` | `services/user-service/internal/handler/admin_handler.go`; nối dây ở `main.go` |
| Rate limit `/admin/query` (120/phút mỗi admin) | `services/api-gateway/internal/proxy/proxy.go` |
| Client query, nhãn VN/EN, định dạng ô, preset danh sách | `apps/web/lib/adminQuery.ts` |
| Khung Admin (sidebar thu gọn, số việc chờ, Ctrl/⌘+K, ví) | `apps/web/app/components/admin/AdminShell.tsx`, `CommandPalette.tsx`; token `[data-admin]` trong `apps/web/app/globals.css`, quy tắc ở `apps/web/DESIGN.md` mục Prova Admin |
| Phòng điều khiển đầu tab Dashboard (câu tóm tắt, 4 làn, cảnh three.js) | `admin/ControlRoom.tsx`, `admin/ChainScene.tsx`; số đếm `useAdminQueues` trong `apps/web/lib/adminQuery.ts` |
| Các tab Prova Admin | `apps/web/app/components/admin/AdminWorkspaceView.tsx` |
| Bảng, danh sách, trang user, panel dòng | `admin/DataTable.tsx` (pill trạng thái `toneOf`/`TONE`), `EntityListView.tsx`, `UserDetailView.tsx`, `RowDrawer.tsx`, `AdminTabs.tsx` |
| Bộ dựng kéo thả, `runnable`, `defaultViz` | `admin/QueryBuilder.tsx`; tab Truy vấn `admin/AdminQueryView.tsx` |
| Biểu đồ SVG (màu theo skill `dataviz`) | `admin/AdminChart.tsx` |
| Dashboard, mẫu `OVERVIEW_TEMPLATE` | `admin/AdminDashboardView.tsx` (đổi mẫu thì chép lại JSON vào `e2e_admin.py`) |
| Flow mock cũ, có nhãn demo | `admin/AdminDemoFlows.tsx` |

## 3. Thêm một dataset

1. Trong migration **mới** của service sở hữu bảng: `CREATE SCHEMA IF NOT EXISTS admin_read;` rồi `CREATE VIEW admin_read.<tên> AS SELECT …`.
   - Có cột `id` (khoá phụ để phân trang ổn định; không có id đơn thì ghép chuỗi như `user_roles`).
   - Kiểu tự định nghĩa (enum, domain) ép `::text`; tiền giữ `numeric`/`bigint` (engine trả mọi ô dạng chuỗi).
   - Không đưa cột ở mục 1.2.
   - GRANT theo khuôn: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN GRANT SELECT ON admin_read.<tên> TO admin_reader; END IF; END $$;`
   - Down: `DROP VIEW IF EXISTS admin_read.<tên>;` và chỉ vậy.
2. Thêm nhãn dataset và cột trong `apps/web/lib/adminQuery.ts` (`DATASETS`, `COLUMNS`). Thiếu nhãn thì web hiện tên gốc.
3. Cột chứa account id: thêm tên vào `USER_ID_COLUMNS` để web hiện tên người và link sang trang user.
4. Thêm một câu trong `e2e_admin.py` (dataset có trong catalog, không có cột nhạy cảm).

Không phải sửa query engine. View mới hiện trong catalog sau tối đa 5 phút (cache), hoặc ngay khi một query nhắc tới dataset lạ (engine nạp lại catalog một lần).

## 4. Đổi view an toàn

- **Thêm cột ở cuối view:** `CREATE OR REPLACE VIEW` được.
- **Bỏ, đổi tên, đổi kiểu hoặc đổi thứ tự cột:** Postgres không cho `CREATE OR REPLACE`. Phải `DROP VIEW` rồi `CREATE VIEW` lại **kèm GRANT** trong cùng một migration; migration down phải tạo lại view cũ (cũng kèm GRANT).
- **Đổi bảng gốc mà view đang dùng** (xoá/đổi tên cột): migration của service đó fail. Đây là chủ đích, sửa view trong cùng migration.
- Widget đã lưu mà dùng cột bị bỏ: chỉ widget đó báo lỗi (`results[i].error`), dashboard vẫn hiện các widget khác. Sửa bằng nút "Sửa truy vấn" trên widget ở chế độ *Sửa*. Khi lưu, server chỉ kiểm query của widget mới hoặc vừa đổi; widget cũ giữ nguyên id và query thì không chặn việc đổi tên, đổi thứ tự (mỗi lần chạy vẫn kiểm lại).

## 5. API

| Route | Quyền | Ghi chú |
|---|---|---|
| `GET /admin/datasets` | `ADMIN_VIEW_ALL` | Catalog 12 dataset, kiểu cột `number/text/id/time/bool/array` |
| `POST /admin/query` `{queries: QuerySpec[1..25]}` | `ADMIN_VIEW_ALL` | Mỗi kết quả `{data}` hoặc `{error:{code,message}}` riêng: `VALIDATION_ERROR`, `QUERY_TIMEOUT`, `INTERNAL`. Cả lô tối đa 15 giây |
| `GET/POST /admin/dashboards`, `PUT/DELETE /admin/dashboards/:id` | `ADMIN_VIEW_ALL` | `PUT` cần `version ≥ 1`; tối đa 24 widget, `viz` ∈ table/bar/line/kpi, `size` 1–3 |
| `POST /admin/users/:id/ban` `{reason, until?}`, `POST /admin/users/:id/unban` | `ADMIN_BAN_USER_ALL` | 400 `CANNOT_BAN_SELF`, 403 `PROTECTED_ACCOUNT`, 404 |
| `POST /moderation/jobs/:id/close` `{reason}` (job-service, có sẵn) | MODERATOR/ADMIN/SUPER_ADMIN | Nút "Đóng job" ở panel dòng; lý do 1–200 ký tự |

Giới hạn `QuerySpec`: ≤ 3 nhóm theo, ≤ 5 đo lường, ≤ 10 lọc, ≤ 100 giá trị mỗi lọc; `limit` mặc định 100, tối đa 1000 (raw) / 500 (aggregate); `offset` ≤ 100000. Ngày dạng `YYYY-MM-DD` là trọn ngày giờ VN.

## 6. Chạy kiểm tra

- Vào admin trên web ở stack dev: đăng nhập web một lần (mã email, Google hay ví), rồi `make seed-admin EMAIL=<email Privy của bạn>` gán ADMIN + SUPER_ADMIN cho tài khoản đó; đăng xuất, đăng nhập lại, mở `http://localhost:3000/?v=admin`. Privy chỉ nhận tài khoản theo DID, không theo email (ADR-010 Q1), nên không có cách "tạo sẵn" tài khoản admin để đăng nhập web.
- `make seed-admin` không có `EMAIL` tạo `admin@example.com` (ADMIN + SUPER_ADMIN) và `admin2@example.com` (ADMIN), mật khẩu `Demo-Password-2026`, **chỉ dùng cho script/API** (`/auth/login`): web không có ô mật khẩu. Script chỉ chạy với gateway `localhost`; không bao giờ đưa tài khoản này vào migration.

- Go (AppControl chặn `go test` trên Windows, chạy trong docker, mount gốc repo vì cần `packages/go-auth`):
  `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/user-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...`
  Test tích hợp (`admin_integration_test.go`) cần thêm `--network p3e2e_default -e PROFILE_TEST_DATABASE_URL=postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable`.
- Web: `cd apps/web && npx vitest run app/components/admin lib/adminQuery.test.ts`, `npm run typecheck`, `npm run lint`, `npm run build`.
- E2E: stack p3e2e (README của `services/asset-service/test/e2e`), mọi service đã migrate, rồi `python e2e_admin.py` (28/28 ngày 04/11/2026).

## 7. Bẫy đã gặp

- **Số migration trùng với nhánh khác.** golang-migrate chỉ chạy version lớn hơn version hiện tại: nhánh merge sau phải đánh số lại trên số lớn nhất. Lúc viết: user 0017, job 0017 (0016 để cho plan bàn giao), asset 0009, escrow 0012 (0008–0011 để cho payment), dispute 0007.
- **Thứ tự migrate trên DB chung:** service migrate trước user-service thì chưa có role, GRANT bị bỏ qua. `GRANT … ON ALL TABLES IN SCHEMA admin_read` trong user-service `0017` vá việc này. Service migrate sau tự GRANT.
- **Cache catalog 5 phút** mỗi process: view mới hoặc cột mới có thể chưa hiện ngay ở web.
- **Ban hết hạn là kiểu lười:** cột `is_banned` trong bảng `accounts` có thể vẫn `true` sau `ban_until`. View `users` và `accountIsBanned` đều tính lại theo `ban_until`; đừng đọc cột trần. `SetBanned` không còn đổi `status`, nên chip "Đang hoạt động" lọc `status = active` **và** `is_banned = false`.
- **Ban không đá access token đang sống:** refresh bị thu hồi ngay, nhưng access token đã cấp còn dùng được tối đa 15 phút.
- **`kyc_submissions` không có `created_at`:** sort mặc định theo `submitted_at`.
- **Giờ trong ô kết quả là chuỗi server viết theo giờ VN;** web hiển thị nguyên giờ đó, không qua `Date` (múi giờ trình duyệt sẽ làm lệch).
- **"Đang mở" của case** là mọi trạng thái trừ `CLOSED`, `FINAL`, `REJECTED`, `WITHDRAWN` (`OPEN_CASE_STATUSES` trong `lib/adminQuery.ts`); thêm trạng thái mới ở dispute-service thì sửa danh sách này. Mốc "quá hạn SLA" cố định theo lúc mở trang, bấm Làm mới vẫn dùng mốc đó.
- **HTML5 drag and drop:** không đọc được `dataTransfer` trong `dragover`, nên trường đang kéo nằm ở state của component.

## 8. Trần đã biết

- Không join giữa các dataset; tên người tra bằng một request thứ hai mỗi trang (`useUserNames`).
- Trục x của biểu đồ đường là các mốc có dữ liệu, không chèn mốc rỗng; khoảng trống thời gian hiện như một đoạn thẳng.
- Biểu đồ cột chỉ vẽ đo lường đầu tiên (các đo lường khác xem bằng "Xem bảng"), tối đa 30 nhóm; biểu đồ đường tối đa 5 chuỗi.
- Biểu đồ chỉ có bảng, cột, đường, KPI (không thêm dependency, D8). Muốn pie/stacked/heatmap thì ADR riêng đề xuất `recharts`.
- Catalog cache theo process (`ponytail:` trong `admin_query_usecase.go`).

## 9. Việc còn mở

- Nối `DisputeView`/flow mock với `/staff/*` thật của dispute-service (plan riêng); khi đó bỏ `AdminDemoFlows`.
- Ngoài phạm vi (ADR-036): xuất CSV, phân quyền theo dashboard, dọn job/tài sản của người bị khoá, app Flutter.

## 10. UAT

Phần C: tìm user theo email → mở chi tiết → thấy job/tài sản/đơn của user → khoá (lý do bắt buộc) → user bị đăng xuất khi access token hết hạn → mở khoá; user có role MODERATOR không có nút Khoá; job NDA hiện "🔒 Job bảo mật"; đóng một job đang mở từ panel dòng.

Phần D: kéo `status` của `jobs` vào *Nhóm theo* ra biểu đồ cột; kéo `created_at` (tháng) + "Đếm số dòng" ra biểu đồ đường; lưu vào dashboard; admin thứ hai mở thấy cùng dashboard; hai admin cùng sửa, người lưu sau thấy dialog "Có admin khác vừa sửa dashboard này" với *Tải lại* / *Lưu thành dashboard mới*.
