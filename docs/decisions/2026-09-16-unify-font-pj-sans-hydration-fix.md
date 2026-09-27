# ADR: Unify frontend font on Plus Jakarta Sans + fix hydration mismatch

Date: 2026-09-16
Status: Accepted
Scope: `apps/web` (Next.js 14, Tailwind v4)

## Context

1. Font trên Google Studio mịn nhưng về local xấu, vỡ (nhất là dấu tiếng Việt).
   Điều tra cho thấy 4 nguyên nhân cộng hưởng:
   - `globals.css` vừa `@import` Google Fonts CDN vừa dùng `next/font` (Inter/PJ Sans/JB Mono),
     lại định nghĩa lại `--font-body/--font-heading` dạng string thuần đè biến của `next/font`
     → font ăn lúc này lúc kia + FOUT trên máy cá nhân.
   - `Plus_Jakarta_Sans` chỉ load subset `latin` → dấu tiếng Việt fallback về font hệ thống.
   - Codebase dùng `font-black` (900) dày đặc trong khi PJ Sans max 800, Outfit max 900
     nhưng Outfit **không có subset Vietnamese** (verify trực tiếp với Google Fonts API).
   - Thiếu font-smoothing (`antialiased`, `optimizeLegibility`).
2. Runtime error hydration: `Server: "Sản phẩm" / Client: "Bảng điều khiển"`.
   Nguyên nhân: đọc `localStorage` trong render path (`Header effectiveUser`,
   `ClientLayout` theme/currentUser initializer) → HTML server/client khác nhau.

## Decision

- **Một family duy nhất: Plus Jakarta Sans** cho heading + body (kể cả logo "Prova"),
  self-host qua `next/font`, subset `vietnamese + latin + latin-ext`, weight 300–800.
  JetBrains Mono cho mono (400–700, có vietnamese).
- Xóa loader Inter (giảm bundle) và `@import` CDN khỏi CSS.
- `font-black` → `font-extrabold` toàn app (~1280 chỗ); chỗ nào kèm `font-mono`
  thì hạ về `font-bold` (JB Mono max 700). Thêm `font-synthesis-weight: none`
  để trình duyệt không bao giờ tự bôi đậm giả.
- Hydration: mọi state từ `localStorage` (theme, session) init giá trị cứng
  (`'light'`/`null`) để khớp server, chỉ sync trong `useEffect` mount;
  `Header` thêm `mounted` gate (chưa mount ép `effectiveUser = null`);
  inline script trong `layout.tsx` giữ `.dark` trước first paint + guard bỏ qua
  lần theme-sync đầu để không nháy.
- `.dark` chỉ nằm trên `<html>` (nguồn duy nhất cho variant `dark:` của Tailwind v4
  qua `@custom-variant`).

## Consequences

- Hết FOUT, hết faux-bold, dấu tiếng Việt đồng nhất một font.
- Trade-off: mất cá tính Outfit ở heading/logo; `font-black` (900) không còn —
  nếu sau này cần đen hơn phải đổi family có 900 + Vietnamese (e.g. Be Vietnam Pro).
