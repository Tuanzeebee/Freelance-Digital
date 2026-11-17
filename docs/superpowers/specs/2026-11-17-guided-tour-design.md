# Guided Tour / Interactive Product Tour — web workspace

Ngày: 2026-11-17 · Nhánh: `feature/guided-tour` (từ `origin/main` 0a79a52f) · ADR: 051 (sẽ viết)

## Mục tiêu

Người dùng mới, sau khi làm xong onboarding và hồ sơ bước đầu, được dẫn đi một vòng
workspace rồi được giới thiệu từng chức năng chính ngay lần đầu mở chức năng đó.
Họ xem lại bất kỳ lúc nào bằng nút **?** trên trang đang xem hoặc trong **Cài đặt**.

Thành công khi:
- Tài khoản mới: đóng `ProfileBasicsDialog` → tour chính tự chạy một lần, không bao giờ tự chạy lại
  (kể cả đổi trình duyệt/máy, vì trạng thái nằm trên server).
- Lần đầu mở một màn có tour → tour của màn đó tự chạy một lần.
- Nút ? mở tour của màn hiện tại; Cài đặt liệt kê mọi tour hợp vai trò, mỗi tour có "Xem lại".
- Tour không bao giờ làm hỏng trang: thiếu phần tử thì bỏ qua bước đó.

Ngoài phạm vi: mobile (đã có guided tour riêng), tour cho các màn còn lại, analytics tour,
admin workspace.

## Quyết định đã chốt

| Câu hỏi | Chọn |
|---|---|
| Phạm vi | Tour chính + 8 tour màn |
| Lưu "đã xem" | Server, user-service |
| Thư viện | Tự viết bằng `motion` có sẵn, không thêm dependency |

## 1. Backend — user-service

**Migration `0020_account_tours`**
```sql
-- up
ALTER TABLE accounts ADD COLUMN tours_seen text[] NOT NULL DEFAULT '{}';
-- down
ALTER TABLE accounts DROP COLUMN tours_seen;
```
Không index: chỉ đọc theo khoá chính của account, không tìm kiếm theo cột này.
Tài khoản cũ nhận `{}`, nghĩa là họ cũng thấy tour chính một lần ở lần vào workspace kế tiếp
(chấp nhận được: người dùng hiện tại chưa từng có hướng dẫn).

**Entity** — `internal/entity/tour.go`
```go
// Tour ids match apps/web/lib/tours.ts.
var TourIDs = []string{
    "main", "manage-jobs", "ai-matching", "job-list", "my-proposals",
    "contracts", "messages", "wallet", "asset-marketplace",
}
```
`Account` thêm `ToursSeen []string \`json:"tours_seen"\`` (luôn trả mảng, không `null`).

**Repository** — `AccountRepository.MarkTourSeen(ctx, accountID, tourID) error`
```sql
UPDATE accounts SET tours_seen = array_append(tours_seen, $2)
WHERE id = $1 AND deleted_at IS NULL AND NOT ($2 = ANY(tours_seen))
```
Một câu lệnh, idempotent, không cần transaction. Các câu đọc account thêm cột `tours_seen`.

**Usecase** — `TourUsecase.MarkSeen(ctx, accountID, tourID)`: id không có trong `TourIDs`
→ `ErrUnknownTour`; còn lại gọi repository, wrap lỗi `fmt.Errorf("usecase.MarkTourSeen: %w", err)`.

**Handler** — trong `MeHandler`:
- `PUT /me/tours/:id` — `requireAuth`, rate limit `RouteLimit{"me-tours", 60, time.Hour}`.
  `200` với `{ "tours_seen": [...] }` sau khi ghi; `400 UNKNOWN_TOUR`; `401` khi thiếu token.
- `GET /me` đã trả `account`; thêm `tours_seen` vào đó nên web không cần request riêng.

Gateway: không sửa — `api.All("/*", cfg.RequireAuth, user)` đã chuyển `/me/tours/*` sang user-service.

**Test**: usecase (id hợp lệ, id lạ, lỗi repo được wrap) ≥ 80%; handler integration với test DB
(PUT hai lần vẫn một phần tử, id lạ 400, thiếu token 401, `GET /me` trả `tours_seen`).

## 2. Web — bộ chạy tour

**`lib/tours.ts`** — dữ liệu thuần, không JSX.
```ts
export type TourId = 'main' | 'manage-jobs' | 'ai-matching' | 'job-list' | 'my-proposals'
  | 'contracts' | 'messages' | 'wallet' | 'asset-marketplace';
export interface TourStep { target: string; title: [vi: string, en: string]; body: [string, string] }
export interface Tour {
  id: TourId;
  roles: Array<'client' | 'freelancer'>;
  screens: string[];          // các activeSidebar mà tour thuộc về; [] = tour chính
  title: [string, string];
  steps: TourStep[];
}
export const TOURS: Tour[];
export function tourForScreen(screen: string, role): Tour | undefined;
export function toursForRole(role): Tour[];
```
`target` là giá trị của `data-tour` (vd `"sidebar"`), overlay tìm `[data-tour="sidebar"]`.

**Trạng thái** — `lib/session.ts`: `Session` thêm `toursSeen: string[]` đọc từ `GET /me`;
thêm `markTourSeen(id)` gọi `PUT /me/tours/:id` và cập nhật session. Lỗi mạng khi ghi:
giữ trạng thái "đã xem" trong bộ nhớ của phiên để không bật lại ngay, không báo lỗi cho người dùng.

**`components/tour/TourProvider.tsx`** — context `{ start(id), active }`.
- Đang có tour chạy thì không tự bật tour khác.
- `start(id)` từ ? hoặc Cài đặt luôn chạy, không đổi server.
- Kết thúc (xong bước cuối) hoặc Bỏ qua: nếu id chưa có trong `toursSeen` → `markTourSeen(id)`.

**Tự bật**
- Tour chính: khi `ProfileBasicsDialog` (mode onboarding) đóng bằng lưu hoặc "Để sau".
  Tài khoản không được hỏi hồ sơ (đã có hồ sơ) mà `main` chưa có trong `toursSeen` →
  bật khi vào dashboard.
- Tour màn: khi `activeSidebar` đổi sang màn có tour, `main` đã xem, tour màn chưa xem,
  không có dialog/tour nào đang mở. Chờ phần tử đầu tiên xuất hiện (tối đa ~1.5s,
  vì nhiều màn tải dữ liệu); không thấy thì không bật và không ghi "đã xem".

**`components/tour/TourOverlay.tsx`**
- Lớp phủ tối toàn màn với ô sáng bao phần tử (box-shadow spread lớn quanh một khung `fixed`
  theo `getBoundingClientRect`), cập nhật khi resize/scroll; phần tử được `scrollIntoView` trước.
- Popover cạnh phần tử (dưới, không đủ chỗ thì trên), trên màn hẹp thì gắn đáy màn hình.
  Nội dung: "2/5", tiêu đề, mô tả, nút Quay lại / Tiếp (bước cuối: "Xong") / Bỏ qua.
- Bàn phím: Esc = Bỏ qua, → = Tiếp, ← = Quay lại; focus đặt vào nút Tiếp, Tab giữ trong popover
  (dùng lại `useDialogFocus`). `role="dialog"`, `aria-modal`, `aria-labelledby`.
- `motion` cho chuyển động khung sáng và popover; `prefers-reduced-motion` → không chuyển động.
- Bước có target không tồn tại hoặc ẩn (kích thước 0) → bỏ qua; không còn bước nào → đóng.
- Giao diện theo `apps/web/DESIGN.md` (token màu, font, bo góc), sáng/tối đều đọc được.

## 3. Danh sách tour và chỗ xem lại

| id | Vai trò | Màn (`activeSidebar`) | Nội dung chính |
|---|---|---|---|
| main | cả hai | — | sidebar, nhóm asset, ô tìm kiếm, thông báo, menu tài khoản / đổi vai trò, nút ? |
| manage-jobs | client | manage-jobs, post-job | danh sách job, nút đăng job, trạng thái, người ứng tuyển |
| ai-matching | client | ai-matching | mô tả yêu cầu, kết quả ghép, mời ứng tuyển |
| job-list | freelancer | job-list, job-recommendations | bộ lọc, thẻ job, gợi ý AI, ứng tuyển |
| my-proposals | freelancer | my-proposals | danh sách đề xuất, trạng thái, rút đề xuất |
| contracts | cả hai | contracts, in-progress | hợp đồng, NDA, bảng task, giao bài |
| messages | cả hai | messages | danh sách cuộc trò chuyện, gửi tệp, gọi thoại/video |
| wallet | cả hai | wallet | số dư, thanh toán VietQR, lịch sử |
| asset-marketplace | cả hai | asset-marketplace, asset-upload | tìm kiếm, thẻ tài sản, giỏ hàng, đăng bán + giấy phép |

Nội dung từng bước viết cụ thể lúc code theo đúng phần tử thật trên màn; chỉ giới thiệu những gì
đang có (không hứa tính năng chưa làm). Ví crypto ghi rõ là demo Fuji (ADR-011).

**Nút ?** — `DashboardHeader`, icon `CircleHelp` (lucide), `aria-label` "Xem hướng dẫn trang này".
Mở `tourForScreen(activeSidebar, role)`, không có thì mở `main`.

**Cài đặt** — `SettingsView` thêm mục "Hướng dẫn sử dụng": danh sách `toursForRole(role)`,
mỗi dòng có tên tour, dấu "đã xem" và nút "Xem lại". Bấm → chuyển `activeSidebar` sang
`screens[0]` (tour chính: giữ màn hiện tại) rồi `start(id)` khi phần tử đầu xuất hiện.

**Đánh dấu phần tử** — thêm thuộc tính `data-tour="..."` vào các phần tử có sẵn; không đổi
layout hay hành vi của chúng.

## 4. Test

- Vitest `TourOverlay`: hiển thị bước, Tiếp/Quay lại/Xong, Esc gọi skip, bỏ qua target thiếu,
  hết target thì đóng.
- Vitest `TourProvider`/logic tự bật: tour chính bật sau khi đóng dialog hồ sơ; tour màn chỉ bật khi
  `main` đã xem; đã xem thì không bật; `start` thủ công không gọi `markTourSeen` khi đã xem.
- Vitest `tours.ts`: mỗi `screens` đều là id có trong sidebar; `toursForRole` đúng vai trò;
  mọi tour id có trong `TourIDs` của Go (kiểm bằng danh sách cố định trong test).
- Go: như mục 1.
- Playwright E2E: tài khoản mới → onboarding → dialog hồ sơ "Để sau" → tour chính chạy hết →
  reload không bật lại → mở Hợp đồng thấy tour màn → nút ? mở lại → Cài đặt "Xem lại".

## 5. Rủi ro

- `DashboardView.tsx` (1246 dòng) và `ClientLayout.tsx` lớn: chỉ thêm `data-tour` và vài dòng
  nối Provider, không refactor.
- Màn tải dữ liệu chậm → phần tử chưa có: xử lý bằng chờ có giới hạn + bỏ qua bước.
- Đổi UI sau này làm mất `data-tour` → bước bị bỏ qua (không lỗi); test `tours.ts` + E2E bắt
  trường hợp tour chính mất hết bước.

## 6. Thứ tự làm (chi tiết ở plan)

1. Backend: migration, entity, repo, usecase, handler, test.
2. Web lõi: `tours.ts`, session, Provider, Overlay, test.
3. Nối vào workspace: tự bật sau hồ sơ, nút ?, Cài đặt, `data-tour` cho tour chính.
4. 8 tour màn: `data-tour` + nội dung.
5. E2E, ADR-051, cập nhật CLAUDE.md/AGENTS.md (dòng user-service), graphify update.
