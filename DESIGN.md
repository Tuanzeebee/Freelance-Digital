# DESIGN.md — Prova

Brand và quy tắc giao diện chung cho web và mobile. Chi tiết từng nền tảng:

- Web (Next.js): `apps/web/DESIGN.md`; token ở `apps/web/app/globals.css`
- Mobile (Flutter): `apps/mobile/DESIGN.md`; token ở `apps/mobile/lib/core/config/theme/`

Hai nơi token đó là nguồn sự thật. Khi file này khác code, code đúng; sửa file này cho khớp.

## Brand

- Tên hiển thị: **Prova**, nền tảng freelance và tài sản số: AI Matching, Smart Contract Escrow, NFT Ownership.
- Cảm giác fintech/Web3 đáng tin: navy, một màu nhấn cobalt, nền sáng hoặc slate tối, card bo góc với viền mảnh, nhiều khoảng trắng.
- Logo: lục giác hình học gradient cobalt. Web: `apps/web/public/prova-logo*.svg` và `LogoSVG`; mobile: `ProvaLogoMark` / `ProvaWordmark`.

## Màu chung

| Vai trò | Giá trị | Web | Mobile |
| --- | --- | --- | --- |
| Cobalt: CTA, active, link, giá | `#0052FF` (web dark: `#3B82F6`) | `brand-cobalt` | `AppColors.brandCobalt` |
| Navy: chữ chính, dải tối | `#0A2540` | `text-text-primary`, `bg-[#0A2540]` | `AppColors.gradientDarkStart` |
| Thành công, đã xác minh | xanh lá | Tailwind `emerald-*` | `success` `#19C37D` |
| Chờ, cảnh báo | cam | Tailwind `amber-*` | `warning` `#FFB020` |
| Lỗi, hành động phá hủy | đỏ | Tailwind `rose-*` / `red-*` | `error` `#EF4444` |

Chỉ cobalt là màu nhấn; tím/violet chỉ làm nhãn phụ theo ngữ cảnh. Web có dark mode, mobile hiện chỉ có light theme.

## Chữ

- **Plus Jakarta Sans**: heading và wordmark trên cả hai nền tảng; web dùng cho mọi chữ, mobile dùng **Inter** cho body/label.
- **JetBrains Mono**: hash, địa chỉ ví, token ID.
- Giá, số tiền: màu cobalt, đậm.

## Nội dung

- Tiếng Việt trước; giữ thuật ngữ Web3 tiếng Anh (AI Matching, Smart Contract, NFT Ownership, Escrow). Web có thêm bản tiếng Anh cho mọi chuỗi.
- Tiền thật hiển thị VND (ADR-011). AVAX / ví crypto chỉ là demo trên Fuji và mang nhãn demo; không hiện USDC, USDT như giá thật.
- Dùng đúng tên trong Domain glossary của `CLAUDE.md` (Asset, Escrow, Stake, Slash, Mint, Matching, Dispute, Violation).
- Mỗi tuyên bố tin cậy trên màn hình ứng với một kiểm tra hoặc bản ghi thật; thiếu dữ liệu thì hiện trạng thái rỗng.

## Khác nhau giữa hai nền tảng (chấp nhận)

| | Web | Mobile |
| --- | --- | --- |
| Bố cục | Landing + workspace có sidebar 256px, nội dung tối đa 1280px | Màn đơn, bottom navigation, lề 20px |
| Component | shadcn/ui + primitives trong `app/components` | Widget trong `lib/shared/widgets` |
| Tương tác | Có hover và focus-visible | Chạm, vùng chạm tối thiểu 44 × 44 |
| Theme | Light và dark | Light |
