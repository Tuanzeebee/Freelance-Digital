# DESIGN.md — Prova Web (`apps/web`)

Quy tắc giao diện khi viết hoặc sửa UI web. Nguồn sự thật là code: token ở `app/globals.css`, font ở `app/layout.tsx`.
Brand chung với mobile: `DESIGN.md` ở gốc repo. Số đo chi tiết từng vùng (landing, workspace shell, type scale, breakpoint, motion): `docs/ui/PROVA_UI_REFERENCE.md`.

## Màu

Dùng utility sinh từ token; màu mới thì thêm token vào `globals.css` trước.

| Vai trò | Utility | Light | Dark |
| --- | --- | --- | --- |
| Nền trang | `bg-bg-primary` | `#FCFDFE` | `#090E1A` |
| Nền phụ, section | `bg-bg-secondary` | `#F5F8FA` | `#0F172A` |
| Card theo theme | `bg-bg-card` | `#FFFFFF` | `#1E293B` |
| Chữ chính | `text-text-primary` | `#0A2540` | `#F1F5F9` |
| Chữ phụ, metadata | `text-text-muted` | `#4E5D6C` | `#94A3B8` |
| Viền | `border-border-primary` | `rgba(10,37,64,.08)` | `rgba(255,255,255,.12)` |
| CTA, active, link, giá | `bg-brand-cobalt`, `text-brand-cobalt` | `#0052FF` | `#3B82F6` |
| Badge brand nhạt | `bg-brand-badge` | cobalt 5% | cobalt 15% |

- Token là *vai trò*: `brand-navy` chuyển gần trắng ở dark, nên nó là màu chữ brand. Dải navy cố định (announcement, Trust, Footer) viết `bg-[#0A2540]`.
- Trạng thái chưa có token, dùng Tailwind: emerald = thành công/verified, amber = chờ/cảnh báo, rose = lỗi/destructive. Mẫu: `bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400`.
- Workspace có bề mặt riêng: card dark `#121824`, canvas `#F4F6F9` / `#0D111A`; cobalt hover `#0042D0`. Sửa màn cũ thì giữ palette của vùng đó; chuẩn hóa toàn app là một thay đổi riêng.
- Prova Admin có bề mặt riêng, xem mục *Prova Admin* bên dưới.

## Font

- Một family: **Plus Jakarta Sans** cho mọi chữ (`font-sans` = `font-heading` = `font-body`). Weight tối đa 800 → `font-extrabold`.
- **JetBrains Mono** (`font-mono`, tối đa `font-bold`) cho hash, địa chỉ ví, token ID, số kỹ thuật.
- Font chỉ load một chỗ: `next/font` trong `app/layout.tsx`, subset có `vietnamese` (quyết định `docs/decisions/2026-09-16-unify-font-pj-sans-hydration-fix.md`).

## Hình khối, icon, motion

- Bo góc theo thang mặc định Tailwind: `rounded-xl` (12px) button/input/menu item · `rounded-2xl` (16px) card/dropdown · `rounded-3xl` (24px) dialog/panel lớn · `rounded-full` pill/avatar.
- Card: viền mảnh + `shadow-sm`; CTA cobalt có shadow xanh nhẹ.
- Icon: `lucide-react` nét outline, `w-4 h-4` khi đi cùng chữ. Logo: `LogoSVG` hoặc `public/prova-logo*.svg`.
- Motion: `motion/react`. Đổi subview fade + Y 15px khoảng 0.35s; hover/toggle 150–300ms.

## Theme và hydration

- Dark mode là class `.dark` trên `<html>`, lưu ở `localStorage['theme']`; script trong `layout.tsx` gắn class trước first paint. Viết màu bằng token hoặc kèm `dark:`.
- Markup đầu tiên của server và client phải giống nhau: đọc `localStorage`/media query trong effect; animation loading dùng biến thể `motion-safe:` / `motion-reduce:` (ADR-027).

## Nội dung

- Tiếng Việt mặc định, có bản tiếng Anh: `t(lang, vn, en)` với `lang: 'VN' | 'EN'`. Chuỗi mới luôn có đủ hai bản.
- Tiền hiển thị VND qua `formatVND` (ADR-011). AVAX (`formatAVAX`) chỉ thuộc rail ví demo Fuji và mang nhãn demo.
- API thiếu dữ liệu thì hiện empty state thật, giữ nguyên bố cục (ADR-022, ADR-023).
- Hash, địa chỉ: `font-mono`, rút gọn bằng `shortAddress`, cho copy (`CopyValue`).

## Component: dùng lại trước khi viết mới

Tìm theo thứ tự, dừng ở chỗ đầu tiên có:

1. `app/components/project-ui` — `StatCard`, `FilterTabs`, `ProgressBar`, `ProjectCard`, `DetailsLayout`, `Dialog` + `DIALOG_BTN`, `ChoiceChips`.
2. `app/components/marketplace/ui.tsx` — class `card` / `input` / `label`; `Button` (primary · dark · secondary · ghost · danger, sm · md · lg, `loading`), `PageHeader`, `BackLink`, `Field`, `Segmented`, `ErrorBox`, `EmptyState`, `Shimmer`, `GridSkeleton`, `CopyValue`, `StatusBadge`, `TxStatus`.
3. `app/components/shared` — `Header`, `UserProfileDropdown`, `LoadingOverlay`, `HelpTip`, `SearchSelect`, `DateField`, `WalletBrandIcon`.
4. `components/ui` (shadcn/ui) — primitive còn thiếu ở trên: popover, dropdown menu, tooltip, select, tabs, sheet…

## shadcn/ui

Cài 03/11/2026: `components.json` (style `radix-vega`, Radix, lucide), component ở `components/ui/`, hàm `cn` từ package `cn`. Token shadcn trong `globals.css` trỏ về token Prova: `primary` → `brand-cobalt`, `background` → `bg-primary`, `card` → `bg-card`, `muted-foreground` → `text-muted`, `border` → `border-primary`, `ring` → `brand-cobalt`.

Thêm component: `cd apps/web && npx shadcn@latest add <tên>`, rồi trước khi commit:

1. `git diff app/globals.css app/layout.tsx`: gỡ phần CLI chèn thêm như `--radius-*`, `--font-*`, font mới hay token màu `oklch` neutral; token mới (vd. sidebar, chart) trỏ về token Prova.
2. **React 18:** app chạy React 18 còn component shadcn bản Tailwind v4 viết không có `forwardRef`. Component nào render phần tử nhận ref (button, input, phần tử con của `asChild`) phải bọc `React.forwardRef` như `components/ui/button.tsx` và có test ref như `components/ui/button.test.tsx`. Thiếu bước này, `<PopoverTrigger asChild><Button/>` mất ref và popover đặt sai chỗ.
3. Chạy `npm run typecheck` và `npx vitest run components`.

Tùy biến ở chỗ dùng bằng `className` / `variant`; file trong `components/ui` chỉ sửa cho bước 2. Component shadcn mang bo góc mặc định (Button `rounded-md`); để khớp Prova truyền `className="rounded-xl"`.

## Prova Admin

Hướng "sổ cái đang chạy" (plan `docs/superpowers/plans/2026-11-04-admin-redesign.md`): việc chờ xử lý đứng trước số liệu, tối là chính, một màu nhấn cobalt.

- Token chỉ có hiệu lực trong `[data-admin]` (khung `admin/AdminShell.tsx`; panel và palette dạng `fixed` tự gắn `data-admin`). Utility: `bg-adm-canvas` / `bg-adm-surface` / `bg-adm-raised`, `border-adm-line` / `border-adm-line-strong`, `text-adm-ink` / `text-adm-muted`, `bg-adm-accent` / `text-adm-accent-ink` / `bg-adm-accent-soft`. Tối: canvas `#0A0F1C`, surface `#0F1626`, raised `#141D30`.
- Trong `[data-admin]`, token chung (`bg-card`, `border-primary`, `text-muted`… và token shadcn) trỏ sang token admin, nên component dùng chung (KYC, `ErrorBox`) tự khớp nền. Màn admin mới thì viết bằng utility `adm-*`.
- Trạng thái: pill có chấm màu theo `toneOf` + `TONE` (`admin/DataTable.tsx`): emerald xong, amber đang chờ, rose lỗi/tranh chấp/bị khoá, còn lại trung tính.
- Số, id, địa chỉ: `font-mono` (trong admin tự `tabular-nums`). Nhãn nhóm, tiêu đề cột, `dt` viết chữ thường, không IN HOA.
- Motion: nền tab trượt bằng `layoutId`, panel dòng trượt spring, số đếm chạy lên ở phòng điều khiển; khung bọc `MotionConfig reducedMotion="user"`. Hoạt cảnh lặp duy nhất là cảnh three.js (`admin/ChainScene.tsx`, tải bằng `next/dynamic`) và chấm "đang chờ" (`motion-safe:`).
- Ctrl/⌘+K mở `admin/CommandPalette.tsx` (bắt trên `document` nên Ctrl+K của header chung không chạy ở Admin); `/` nhảy vào ô tìm của danh sách.
- Lưới widget 3 cột chỉ từ `xl`: ở 1024px có sidebar, widget một cột quá hẹp cho biểu đồ.

## Checklist trước khi giao UI

- [ ] Màu qua token, có biến thể `dark:`
- [ ] Chuỗi có cả VN và EN
- [ ] Đủ trạng thái loading (skeleton/spinner), lỗi có retry, empty state thật
- [ ] Hành động blockchain hiện trạng thái giao dịch (`TxStatus`)
- [ ] Hash/địa chỉ dùng mono và copy được
- [ ] Nút chỉ có icon có `aria-label`; dialog giữ focus (`useDialogFocus`); thấy rõ `focus-visible`
- [ ] Responsive tại `sm` / `md` / `lg`
