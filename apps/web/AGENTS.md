# apps/web — Prova Web (Next.js)

Quy tắc riêng cho `apps/web`, cộng thêm vào `CLAUDE.md` / `AGENTS.md` ở gốc repo.
Viết hoặc sửa UI: đọc `DESIGN.md` trong thư mục này trước.

## Stack đang chạy

`package.json` là nguồn; khi skill `nextjs` (vẫn mô tả `src/`, NextAuth, Zustand, Axios) khác code thì code và file này đúng.

- Next.js 14.2.5 App Router, React 18.3, TypeScript strict.
- Tailwind v4: cấu hình nằm trong `app/globals.css` (`@theme`), không có `tailwind.config`.
- shadcn/ui (Radix) ở `components/ui`, `lucide-react`, `motion/react`.
- Đăng nhập Privy (`@privy-io/react-auth`); ví wagmi v2 + viem; dữ liệu TanStack Query v5 qua các hook trong `lib/`.
- API: `lib/api.ts` (`api`, `request`, `errorMessage`) gọi `/api/v1` cùng origin, đọc envelope `{success, data, error, meta}`. Access token chỉ ở bộ nhớ, refresh token là cookie httpOnly; 401 refresh một lần rồi thử lại.
- OCR KYC: tesseract.js; đọc QR: zxing-wasm; cả hai chạy trên trình duyệt người duyệt (ADR-033).

## Cấu trúc

- Web là SPA trên route `/`: `app/page.tsx` render `ClientLayout`, màn hình nằm trong state. `lib/nav.ts` phản chiếu state ra query `?v=&role=&tab=&job=&contract=&ctab=&conversation=` để reload về đúng màn; mở màn từ nơi khác bằng `requestOpen`, tạo link bằng `dashboardHref`.
- Route App Router riêng chỉ có `/kyc-selfie` và `/oauth/callback`. Màn mới là view/tab mới trong `ClientLayout` / `DashboardView`; chỉ tạo `app/<route>/page.tsx` khi thật sự cần URL độc lập.
- `app/components/<khu vực>/`: view theo domain (client, freelancer, contracts, marketplace, workspace, admin, wallet, nda, notifications, landing, shared, project-ui).
- `components/ui/`: shadcn/ui. `lib/`: API, session, ví, format, hook dữ liệu theo domain.
- Alias `@/*` → `apps/web/*`. Test đặt cạnh file nguồn: `*.test.ts(x)`.

## Lệnh (chạy trong `apps/web`)

```bash
npm run dev          # next dev
npm run typecheck    # tsc --noEmit
npm run lint
npm test             # vitest run, toàn bộ
npx vitest run lib/jobs.test.ts   # một file
npm run build        # dừng next dev trước khi build
```

## Quy tắc đã chốt

Mỗi dòng có ADR trong `docs/decisions/`; đọc ADR trước khi đổi hành vi liên quan.

- **Ví và hồ sơ (ADR-022):** ưu tiên EIP-6963 và provider riêng của OKX/Core; mỗi nút ví chỉ mở đúng ví của nó. Hồ sơ của mình đọc/ghi `/profiles/me`, đồng bộ session sau khi lưu thành công, cache key theo account. Dữ liệu thiếu thì để trống, không điền thông tin cá nhân mẫu.
- **Đăng nhập ví:** single-flight trong một tab, kể cả khi modal remount. RPC `-32002` (kể cả khi bị bọc) nghĩa là ví đang có yêu cầu chờ: hướng dẫn người dùng xử lý trong extension, không tự gửi lại yêu cầu quyền.
- **Thống kê và lịch sử hồ sơ (ADR-023):** các section luôn hiện, rỗng thì có empty state thật. Dùng lại `profiles`, `reviews`, `review_eligibility`, `portfolio_items`, `audit_logs`. Uy tín chỉ tính review đã xác minh và đang hiển thị; chưa có review là "chưa rõ". Tiền là chuỗi số nguyên, nhóm theo tiền tệ. Lịch sử audit không lộ dữ liệu xác thực/KYC riêng tư.
- **Bố cục hồ sơ:** khi nối dữ liệu thật vẫn giữ hero, 7 tab, 4 card thiết lập, thống kê, kỹ năng, uy tín, hoạt động và icon gốc. Badge và số đếm lấy từ state thật; giữ section đã style, không đổi thành text trơn, không đưa lại thành tích mẫu.
- **Logo ví đã liên kết (ADR-028):** `useLinkedWalletBrands` lấy theo thứ tự: `wallet_type` trên server → kết nối wagmi đang sống qua connector riêng → bộ nhớ trình duyệt. Chỉ thấy extension đã cài thì chưa đủ để kết luận brand; brand chưa biết giữ icon generic.
- **Điều hướng tài khoản (ADR-024):** link trong account menu có URL thật; dùng `requestOpen` khi header không có setter sidebar. Phát hiện wallet provider đến muộn mà không cần reload; việc mở store không có nghĩa là đã cài. Tìm kiếm chat nhận từ trong tên tiếng Việt và địa chỉ ví, loại chính mình và tài khoản đã xóa/bị cấm.
- **CTA "Get started" ở trang chủ:** kiểm tra session thật (chờ restore khi cần); chưa đăng nhập → mở login, đã đăng nhập → vào thẳng dashboard theo role. Profile hiển thị từ cache không đủ để điều hướng như đã đăng nhập.
- **Chat (ADR-021, 025):** chat do module `chat` trong notification-service xử lý, gateway `/api/v1/chat/*`. Tin nhắn đã lưu là nguồn thật, WebSocket chỉ là tín hiệu; REST polling bù tín hiệu bị lỡ. Chat không lộ metadata của Job bảo mật. Presence chỉ người trong cuộc trò chuyện thấy; không có dữ liệu presence nghĩa là "chưa rõ", không phải offline.
- **Header và thông báo chat (ADR-026):** header hiện avatar thật của session. Đọc chat chỉ xóa thông báo khớp tới read sequence. Bấm chuông mở đúng conversation ID, kể cả thread cũ, không đổi role. Header public và workspace dùng chung `UserProfileDropdown`; logout nằm trong menu đó.
- **Hydration (ADR-027):** markup đầu tiên của server và client giống hệt nhau. Animation loading dùng biến thể CSS `motion-safe` / `motion-reduce`; DOM ban đầu không rẽ nhánh theo reduced-motion của trình duyệt.
- **Root của app** là `<section id="prova-root">`: React runtime đóng gói có thể nhầm một `div` bị chèn vào đầu `body` là root. Header và page vẫn server-render; giữ test hồi quy hydration với node lạ. Navbar giữ công tắc theme và tóm tắt tài khoản; sidebar workspace không lặp lại hai widget này.
- **Giỏ hàng (ADR-047):** giỏ lưu ở asset-service (`/me/cart`, `lib/cart.ts`), chỉ nhớ món cần mua, không lưu giá. Thanh toán vẫn là một đơn escrow cho một asset: tab `cart` cho chọn nhiều món rồi trả lần lượt qua `CheckoutPanel`, đơn của món nào chỉ tạo khi tới lượt món đó. Hàng đợi là bản chụp lúc bấm thanh toán, vì món đã trả tự rời giỏ trên server. `lib/orders` không import `lib/cart` (kéo theo `lib/session` vào mọi chỗ dùng orders).
- **Giấy phép tài sản (ADR-050):** tối đa 3 gói, người mua chọn đúng một gói mỗi đơn. Quy tắc và điều khoản nằm trong `lib/licenses.ts` (thuần, có test); đổi chữ điều khoản thì tăng `TERMS_VERSION` cùng `LicenseTermsVersion` của escrow. `/verify?code=` không hiện gì về người mua; tên dự án là thứ duy nhất công khai và ô nhập phải cảnh báo điều đó. NFT chỉ là bằng chứng kỹ thuật, không viết như chứng nhận quyền tác giả.
- **Ví testnet (ADR-054):** `lib/sandboxWallet.ts`, `wallet/SandboxWalletView`, `wallet/TopupDialog`, route công khai `/sandbox/topup/[id]` (token ở fragment URL). Màn ví testnet chỉ hiện token, không hiện VND hay tỉ giá; giá testnet chỉ hiện trên tài sản demo và thay cho giá VND, không đặt cạnh nhau; chỉ tài khoản `SANDBOX` nhập được và thấy tài sản demo trong Marketplace, tìm kiếm (`demo` trên `PublicAsset`). `PaymentMethodPicker` chọn VietQR hoặc ví: tài sản demo không nhận VietQR, tài sản thường không nhận ví. QR vẽ bằng `uqr`, không phải VietQR.
- **Khu vực khác:** liên kết/gỡ ví ADR-029 · trang bảo mật, 2FA ADR-032 · KYC duyệt thủ công ADR-033 · thanh toán VietQR, SePay ADR-011, ADR-037.
