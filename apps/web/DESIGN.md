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

## Font

- Một family: **Plus Jakarta Sans** cho mọi chữ (`font-sans` = `font-heading` = `font-body`). Weight tối đa 800 → `font-extrabold`.
- **JetBrains Mono** (`font-mono`, tối đa `font-bold`) cho hash, địa chỉ ví, token ID, số kỹ thuật.
- Font chỉ load một chỗ: `next/font` trong `app/layout.tsx`, subset có `vietnamese` (quyết định `docs/decisions/2026-09-16-unify-font-pj-sans-hydration-fix.md`).

## Hình khối, icon, motion

- Bo góc theo thang mặc định Tailwind: `rounded-xl` (12px) button/input/menu item · `rounded-2xl` (16px) card/dropdown · `rounded-3xl` (24px) dialog/panel lớn · `rounded-full` pill/avatar.
- Card: viền mảnh + `shadow-sm`; CTA cobalt có shadow xanh nhẹ.
- Icon: `lucide-react` nét outline, `w-4 h-4` khi đi cùng chữ. Logo: `LogoSVG` hoặc `public/prova-logo*.svg`.
- Motion: `motion/react`. Đổi subview fade + Y 15px khoảng 0.35s; hover/toggle 150–300ms.

### Landing gallery 3D (12/11/2026)

- Hero dùng nền navy cố định `#090E1A`, chữ sáng và CTA cobalt `#0052FF` trong cả hai theme, theo mockup v4 đã duyệt. Nội dung bên dưới vẫn dùng token theme. CSS Modules giữ các màu của gallery/header/footer trong phạm vi landing.
- Ngoại lệ motion cho hero: **Three.js** tạo mesh/texture thật, **GSAP ScrollTrigger** điều khiển vị trí theo cuộn. Tải renderer bằng dynamic import; một canvas, không autoplay, DPR giới hạn 1.5 ở mọi kích thước. Các màn khác tiếp tục dùng `motion/react`.
- Gallery bám tỷ lệ mockup v4: card ảnh gần vuông, Z rotation riêng, anchor theo màn hình được chiếu tại đúng độ sâu để giữ trọn khung. Studio dùng PMREM từ RoomEnvironment cục bộ, frame vát cạnh và khối kính có thể tích thật. Reflection desktop 512×256; mobile dùng vùng sáng/contact shadow với transmission giảm độ phân giải. Không tải thêm HDR/model từ CDN.
- Chỉ chuyển sang trạng thái WebGL sau frame đầu vẽ thành công; khởi tạo/vẽ lỗi trả lại artwork HTML và dispose phần đã cấp phát. Hai WebP local đã tối ưu dùng `next/image unoptimized` để không phụ thuộc Sharp runtime cho landing.
- Desktop: gallery bao quanh nội dung và chuyển thành hàng khi cuộn. Mobile: copy trước, gallery compact riêng bên dưới; kéo ngang xoay, kéo dọc cuộn native. Phím trái/phải xoay; Home đặt lại góc nhìn. Theo yêu cầu owner, bỏ toolbar mũi tên/reset và CTA Bắt đầu ngay trên header; giữ CTA theo hành trình trong nội dung.
- Reduced motion dùng artwork HTML tĩnh; WebGL lỗi/mất context vẫn giữ đầy đủ CTA. Dừng render khi tab ẩn hoặc gallery ra khỏi viewport; dispose GPU, observer, listener, RAF và GSAP khi unmount. Đổi breakpoint không chủ động làm mất context của canvas đang dùng.
- CTA giữ đích đến qua đăng nhập/onboarding, kể cả OAuth reload; chỉ lưu action cho phép trong sessionStorage, không lưu role/quyền hay dữ liệu xác thực. Role cuối cùng lấy từ session thật.
- Thứ tự landing: Hero → Công nghệ nền tảng → nội dung nhóm người dùng/giá trị/hành trình → Footer. Thông báo beta mobile dùng bản ngắn nhưng vẫn ghi rõ VietQR test và crypto demo Fuji.
- Khu vực cuối chỉ giữ ba hành trình Khám phá tài sản số / Thuê freelancer / Đăng nhu cầu dự án. Theo yêu cầu owner, bỏ hai CTA Bắt đầu ngay / Kết nối ví và dòng ghi chú crypto bên dưới.
- Quy trình 4 bước căn giữa số bước, tiêu đề và mô tả. Desktop dùng 4 cột với đường nối ngang; mobile xếp dọc ở giữa, đường nối nằm trong khoảng trống giữa các bước.
- Chữ mang nội dung trong preview sản phẩm tối thiểu 12px ở mọi breakpoint; nội dung dạng ảnh minh họa mã nguồn không áp dụng thang chữ UI. Các sơ đồ tính năng nằm trực tiếp trên bề mặt section/card, không lặp thêm khung trắng và shadow; Marketplace chỉ giữ một khung ứng dụng. Thumbnail code/3D/âm thanh dùng màu token và không có glow/filter trang trí.
- ScrollTrigger lấy section từ DOM khi ref của ancestor chưa được React gắn; range kết thúc đúng lúc sticky nhả, scrub 0.35s. Copy desktop dịch lên 80px và gợi ý kéo/cuộn mờ đi để nhường chỗ cho hàng Asset. Giữ vật liệu kính và phản chiếu Three.js đầy đủ; đo scroll bằng Chromium trên GPU thật, không suy ra độ mượt từ kiểm tra screenshot chạy SwiftShader.
- Trước frame WebGL đầu, dùng `compileAsync` chuẩn bị shader cho camera chính, camera phản chiếu và mặt sau khối kính. HTML artwork vẫn hiện trong lúc chuẩn bị; lỗi hoặc unmount vẫn dispose đầy đủ. Tránh compile shader mới khi khối kính đi vào camera phản chiếu ở giữa lượt cuộn đầu.
- Chữ/link accent trong landing dùng `--landing-accent-ink` (`#0042D0` sáng / `#60A5FA` tối) để đủ tương phản trên nền badge/card. Nút đăng nhập trong landing giữ nền cobalt cố định `#0052FF` và chữ trắng ở cả hai theme, giống CTA hero.
- Spec: `docs/superpowers/specs/2026-11-12-prova-landing-3d-design.md`.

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

## Checklist trước khi giao UI

- [ ] Màu qua token, có biến thể `dark:`
- [ ] Chuỗi có cả VN và EN
- [ ] Đủ trạng thái loading (skeleton/spinner), lỗi có retry, empty state thật
- [ ] Hành động blockchain hiện trạng thái giao dịch (`TxStatus`)
- [ ] Hash/địa chỉ dùng mono và copy được
- [ ] Nút chỉ có icon có `aria-label`; dialog giữ focus (`useDialogFocus`); thấy rõ `focus-visible`
- [ ] Responsive tại `sm` / `md` / `lg`
