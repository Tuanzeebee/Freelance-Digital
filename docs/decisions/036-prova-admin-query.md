# ADR-036: Prova Admin — dữ liệu admin qua view `admin_read` và query engine trong user-service

- **Trạng thái:** Accepted (2026-11-04, owner duyệt sau Phần D)
- **Người quyết định:** Tuan (owner). Plan đã chốt sau review của owner ngày 04/11/2026.
- **Tham chiếu:**
  - Kế hoạch: [2026-11-03-prova-admin.md](../superpowers/plans/2026-11-03-prova-admin.md)
  - [ADR-011](011-payment-vietqr-primary-crypto-demo.md) (VND thật, AVAX demo), [ADR-012](012-job-confidentiality.md) (job bảo mật), [ADR-023](023-profile-statistics-history.md) (tiền là chuỗi số nguyên), [ADR-030](030-docker-memory-dev-prod.md) (RAM), [ADR-033](033-kyc-manual-review.md) (KYC)

---

## 1. Bối cảnh

Owner yêu cầu (03/11/2026) một khu "Prova Admin" dùng lại khung Prova Workspace: quản lý người dùng (xem job, tài sản, đơn hàng, tranh chấp, KYC của từng người; khoá/mở khoá) và một dashboard truy vấn linh động, kéo thả hoặc bấm chọn trường để ra số liệu.

Hiện trạng: màn admin trên web gần như toàn mock (chỉ duyệt KYC là thật). Dữ liệu cần xem nằm ở bảng của năm service khác nhau, nhưng mọi service dùng chung một database `freelance`.

## 2. Quyết định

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

## 3. Hệ quả

- Thêm một dataset cho admin = thêm một view trong migration của service sở hữu bảng (có cột `id`, kèm GRANT cho `admin_reader`), không phải sửa query engine.
- Đổi hoặc xoá cột mà view đang dùng thì migration của service đó fail. Đây là chủ đích: buộc sửa view cùng lúc (xem HANDOVER admin, mục "Đổi view an toàn").
- Nếu sau này tách database theo service, các view phải thành read-model nuôi bằng event.
- `violation_reports.reporter_id` hiện cho admin là chủ đích (D4): admin xử lý vi phạm cần biết ai báo, chỉ admin thấy, mọi query đều được audit, và view không lộ ra phía người bị báo cáo.
- `jobs.title` của job `anonymous`/`nda` là `NULL` trong view: admin không tìm job bảo mật theo tên được, nhưng vẫn quản lý được qua id, trạng thái và ngân sách.

## 4. Kết quả thực hiện (04/11/2026, nhánh `feature/admin`, chưa merge)

Bốn phần của plan đã code xong, owner duyệt từng phần. Sổ tay: [docs/admin/HANDOVER.md](../admin/HANDOVER.md).

| Kiểm tra | Kết quả |
|---|---|
| user-service, mọi package (cả test tích hợp với Postgres thật) | xanh, usecase 84,3% |
| api-gateway | xanh |
| Web `npx vitest run` | 1326/1326 (sau đợt sửa của review cuối); `tsc`, lint (0 lỗi), `next build` xanh |
| `e2e_admin.py` (stack p3e2e) | 28/28: catalog, job bảo mật, query engine, khoá/mở khoá, dashboard (version, 409), mẫu Tổng quan chạy một lô |
| `e2e_persona.py` | 10/10 (không giảm) |
| Gửi đúng các spec web dựng (mọi preset, chip, tìm, trang 2, sort từng cột, trang user, đóng job) lên backend thật | 10/10 |

Chỗ làm khác lời văn ở mục 2 (ghi lý do trong ledger của plan):

- **D5:** tên người ở các cột `*_id` không đi chung lô với dữ liệu trang (phải có id của trang trước mới biết tra ai): mỗi trang là hai request, một lấy dữ liệu, một tra tên cho mọi cột người dùng.
- **D7 phía web:** bộ dựng tự thêm *Nhóm theo Tiền tệ* khi đo tiền mà chưa cố định tiền tệ; biểu đồ có nhiều tiền tệ vẽ mỗi tiền tệ một hình riêng, không chung trục.
- **D11:** chip "Đang hoạt động" lọc `status = active` và `is_banned = false`, vì khoá không còn đổi `status`. Hạn khoá chọn theo ngày là hết ngày đó giờ VN.
- **D12:** vẫn còn vài chỗ so `role === 'admin'`, nhưng đó là role giao diện mà `legacyProfile` suy ra từ `isAdmin`, nên vẫn một nguồn quyết định; vào màn admin luôn kiểm `isAdmin(getSession())`. Flow mock cũ nằm ở `AdminDemoFlows` với băng "Demo — mô phỏng".
- **D8:** màu biểu đồ là 5 màu đầu của palette mẫu trong skill `dataviz`, đã chạy bộ kiểm trên nền card Workspace (`#ffffff`, `#121824`): đạt mọi ngưỡng bắt buộc ở cả hai chế độ; ba màu sáng dưới 3:1 nên biểu đồ luôn có chú thích hoặc nhãn giá trị và nút "Xem bảng".

