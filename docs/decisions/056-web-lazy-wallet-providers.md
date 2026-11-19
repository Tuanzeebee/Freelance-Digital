# ADR-056: Chỉ tải Privy + wagmi khi cần (web)

- **Status:** Proposed (20/11/2026, chờ owner duyệt)
- **Context:** ADR-010 (Privy), ADR-027 (hydration), ADR-039 (landing + workspace một domain), nhánh `feature/web-perf`

## Context

`app/providers.tsx` nằm trong root layout và bọc mọi trang bằng `PrivyProvider` + `WagmiProvider`. Build production (20/11) cho thấy chunk của Privy + wagmi + viem nặng khoảng **420 KB gzip trên tổng 681 KB** JS mà trang `/` tải lần đầu. Vì nằm ở layout nên `/verify`, `/terms`, `/[slug]`, `/kyc-selfie`, `/sandbox/topup` cũng tải chunk này, dù không trang nào gọi hook của Privy hay wagmi. Bảng route của `next build` không cộng chunk của layout vào từng trang, nên các trang đó trông như chỉ khoảng 92 KB.

Chỉ có ba chỗ thật sự cần hai provider này, và cả ba đều nằm trong `ClientLayout`: modal đăng nhập (`AuthView` cùng `PrivyLoginGate`), workspace (`dashboard`, `escrow`) và Prova Admin (`admin`). Landing, Products, Docs, Pricing, AI Matching và Onboarding không gọi hook ví nào.

## Decision

### D1. Root layout không còn Privy/wagmi

`Providers` chỉ giữ `QueryClientProvider` và phần xoá cache khi đổi tài khoản. `PrivyProvider` + `WagmiProvider` chuyển sang `app/components/auth/WalletProviders.tsx`. Module này cũng re-export `PrivyLoginGate`, nên SDK Privy không còn nằm trong bundle của landing.

### D2. `ClientLayout` tải module ví khi có dấu hiệu cần

Module được tải (import động, chỉ một lần mỗi tab) khi có một trong các dấu hiệu sau:

- đã có phiên Prova (`useSession()`);
- modal đăng nhập mở, hoặc view là `login` / `register`;
- view là `dashboard`, `escrow` hoặc `admin`;
- khi tải trang (`walletBootHint()` trong `lib/privy.ts`): URL có `privy_oauth_*` (Google/GitHub quay về, Privy phải mount mới hoàn tất được), có dấu đăng nhập mới trong sessionStorage, `?v=` là màn cần đăng nhập, `?oauth=`, `?wallet=` hoặc handoff đăng nhập từ domain landing.

Khách chỉ xem landing không tải module này.

### D3. Không render phần cần ví trước khi module xong

Trong lúc chờ, workspace và admin hiện khung trống (`aria-busy`), còn modal đăng nhập hiện `LoadingOverlay`. Khi module về, cây trong `ClientLayout` được bọc provider và mount lại **một lần**. State của chính `ClientLayout` (view, modal đang mở, hành động đang chờ) nằm ngoài phần mount lại nên vẫn giữ nguyên. Lần render đầu ở client vẫn không có provider, giống hệt HTML của server (ADR-027).

### D4. Đăng nhập Privy an toàn khi Privy mount muộn

- `usePrivyLogin` đọc dấu "đăng nhập mới" **trước** `await restoreSession()`. Nếu người dùng bấm đăng nhập trong lúc chờ, phiên Privy cũ (Prova đã thu hồi) không bị coi là lần đăng nhập vừa bắt đầu.
- `AuthView` khoá nút email / Google / GitHub cho tới khi Privy `ready`. Bước dọn phiên Privy cũ chạy xong trước khi người dùng có thể bắt đầu một lần đăng nhập mới.

## Consequences

- Landing và các trang công khai bớt khoảng 420 KB JS gzip. Chỉ người đăng nhập hoặc mở modal mới tải phần này.
- Lần đầu mở modal đăng nhập phải chờ tải chunk (có overlay). Người đã đăng nhập không bị ảnh hưởng, vì dấu hiệu khi tải trang kích hoạt việc tải ngay từ đầu.
- Phiên Privy còn sót sau khi phiên Prova hết hạn không bị dọn ngay lúc tải trang nữa, mà được dọn lần tới khi `PrivyLoginGate` mount (mở modal). Phiên này không đổi được thành phiên Prova nếu không có dấu đăng nhập mới (D4).
- Component mới cần hook Privy/wagmi chỉ được dùng trong workspace, admin hoặc modal đăng nhập. Nếu cần ở view khác, phải thêm view đó vào danh sách ở D2.
