# Prova — Brand & UI reference cho AI

> Phân tích từ source code ngày 12/10/2026. Phạm vi: landing page, workspace Client/Freelancer, các mẫu Admin/Marketplace và `apps/web/app/globals.css`. Đây là tài liệu tham chiếu giao diện hiện có, không phải thiết kế lại. Chưa kiểm chứng bằng ảnh chụp trình duyệt; kích thước dưới đây lấy từ CSS/class trong source, không phải số đo screenshot.

## 1. AI đọc phần này trước khi tạo UI

**Brand hiển thị: Prova.** Ngôn ngữ hình ảnh là fintech/Web3: navy, cobalt, nền trắng hoặc slate tối, chữ sans rõ ràng, logo hình học, card bo góc và đường viền nhẹ. Cảm giác “minh bạch, an toàn, sở hữu” là diễn giải từ bố cục và nội dung hiện có.

- Dùng **Plus Jakarta Sans** cho heading, body, navigation và wordmark; **JetBrains Mono** cho code, hash, địa chỉ ví và một số số liệu kỹ thuật.
- Dùng màu qua semantic utilities: `bg-bg-primary`, `bg-bg-secondary`, `bg-bg-card`, `text-text-primary`, `text-text-muted`, `text-brand-cobalt`, `border-border-primary`.
- Landing page: nội dung thoáng, container 1280px, hero căn trái, CTA cobalt, xen kẽ section sáng và dải navy.
- Workspace: header 64px, sidebar desktop 256px, nội dung căn trái, card/form có mật độ cao hơn, padding 16/24/32px theo viewport.
- Navigation landing active = chữ cobalt + underline; navigation workspace active = nền cobalt + chữ trắng. Giữ đúng hai kiểu này theo ngữ cảnh.
- `.dark` trên `<html>` là nguồn theme duy nhất; mặc định light, lựa chọn lưu ở `localStorage['theme']`.
- Giữ stack thực tế: Next.js 14.2.5, React 18, TypeScript, **Tailwind v4**, `lucide-react`, `motion/react`. Khi cần UI Marketplace, ưu tiên primitives đang có trong `marketplace/ui.tsx`.

**Cách dùng:** xác định màn hình là landing hay workspace → đọc phần tương ứng → lấy tokens/font → tái sử dụng component nguồn → kiểm tra checklist cuối file. Các code block ở phần 8–10 là mẫu rút gọn, có ghi rõ khác biệt với production.

## 2. Nguồn tham chiếu và thứ tự ưu tiên

Mọi đường dẫn trong bảng tính từ root repository. Nếu source thay đổi sau ngày phân tích, source hiện tại có ưu tiên cao hơn bản snapshot này.

| Nguồn | Vai trò |
| --- | --- |
| `apps/web/app/globals.css` | Màu light/dark, mapping Tailwind v4, base typography, scrollbar, shimmer |
| `apps/web/app/layout.tsx` | Font loader, CSS variables, `<html lang="vi">`, script theme trước first paint |
| `docs/decisions/2026-09-16-unify-font-pj-sans-hydration-fix.md` | Quyết định font và hydration đã được chấp nhận |
| `apps/web/app/components/shared/ClientLayout.tsx` | Ghép landing sections, chọn view, theme, header/footer theo ngữ cảnh |
| `apps/web/app/components/shared/Header.tsx` | Announcement bar, nav marketing, ngôn ngữ, theme, auth, mobile drawer |
| `apps/web/app/components/shared/LogoSVG.tsx` | Logo Prova và biểu tượng đối tác |
| `apps/web/app/components/landing/HeroSection.tsx` | Hero, type scale, video nền, CTA |
| `apps/web/app/components/landing/{StatTicker,PartnersSection,HowItWorksSection,ShowcaseSection,TrustSection,ReviewsSection,MetricsSection,Footer}.tsx` | Các thành phần landing; ngoặc nhọn là cách viết gọn danh sách file |
| `apps/web/app/components/workspace/DashboardHeader.tsx` | Header workspace, search, cart, notification, profile |
| `apps/web/app/components/workspace/DashboardView.tsx` | Sidebar, role switcher, mobile tabs, breadcrumb, content wrapper |
| `apps/web/app/components/workspace/{ProfileView,ContractsManagementView}.tsx` | Card, grid và typography màn hình nghiệp vụ |
| `apps/web/app/components/client/ClientPostJobView.tsx` | Form/stepper nhiều bước trong workspace |
| `apps/web/app/components/admin/AdminWorkspaceView.tsx` | Layout admin riêng |
| `apps/web/app/components/marketplace/ui.tsx` | Button, Field, PageHeader, Segmented, trạng thái loading/error/empty |

Graph hiện có giúp xác định `DashboardHeader`, `Header`, `ClientLayout`, `layout.tsx` và `AdminWorkspaceView`; thông số UI trong tài liệu được đối chiếu trực tiếp với source vì graph không thay thế việc đọc CSS.

## 3. Màu sắc

### 3.1. Tokens chính — giá trị chính xác từ globals.css

Tên token là **vai trò**, không phải màu cố định. Ví dụ `--brand-navy` chuyển thành gần trắng trong dark theme để dùng làm foreground; không dùng tên đó để mặc định tạo một nền navy bất biến.

| CSS variable | Light | Dark | Tailwind utility tiêu biểu / mục đích |
| --- | --- | --- | --- |
| `--brand-navy` | `#0A2540` | `#F1F5F9` | `text-brand-navy`: brand foreground |
| `--brand-cobalt` | `#0052FF` | `#3B82F6` | `bg-brand-cobalt`, `text-brand-cobalt`: CTA, active, accent |
| `--brand-text` | `#0E1E2E` | `#E2E8F0` | `text-brand-text`: chữ brand phụ |
| `--brand-badge-bg` | `rgba(0,82,255,0.05)` | `rgba(59,130,246,0.15)` | `bg-brand-badge`: badge brand nhẹ |
| `--bg-primary` | `#FCFDFE` | `#090E1A` | `bg-bg-primary`: nền trang |
| `--bg-secondary` | `#F5F8FA` | `#0F172A` | `bg-bg-secondary`: section/nền phụ |
| `--bg-card` | `#FFFFFF` | `#1E293B` | `bg-bg-card`: card theo global theme |
| `--text-primary` | `#0A2540` | `#F1F5F9` | `text-text-primary`: tiêu đề/chữ chính |
| `--text-secondary` | `#0E1E2E` | `#E2E8F0` | `text-text-secondary`: chữ phụ |
| `--text-muted` | `#4E5D6C` | `#94A3B8` | `text-text-muted`: mô tả/metadata |
| `--border-primary` | `rgba(10,37,64,0.08)` | `rgba(255,255,255,0.12)` | `border-border-primary`: viền chính |
| `--border-secondary` | `rgba(10,37,64,0.05)` | `rgba(255,255,255,0.06)` | `border-border-secondary`: viền nhẹ |
| `--header-bg` | `rgba(252,253,254,0.85)` | `rgba(9,14,26,0.85)` | `bg-header-bg`: token có sẵn, không phải nền thực tế của mọi header |
| `--lang-btn-bg` | `#FFFFFF` | `#1E293B` | `bg-lang-btn`: token có sẵn; nhiều nút hiện dùng `bg-bg-card` |

Alpha utilities như `bg-brand-cobalt/10` và `border-border-primary/60` tạo lớp màu từ token; `/60` là 60% của token vốn đã có alpha, không có nghĩa viền đục 60%.

### 3.2. Màu cục bộ đang dùng ngoài globals.css

| Vùng | Light / màu cố định | Dark | Ghi chú tái sử dụng |
| --- | --- | --- | --- |
| Workspace canvas | `#F4F6F9` | `#0D111A` | `DashboardView` và Admin; khác `bg-bg-primary` |
| Workspace header/sidebar, nhiều card | `#FFFFFF` | `#121824` | Khác global `--bg-card` dark = `#1E293B` |
| Marketplace card | `#FFFFFF` | `#0F1522` | Token class `card` trong `marketplace/ui.tsx` |
| Marketplace input | `#FFFFFF` | `#0B111C` | Token class `input` trong `marketplace/ui.tsx` |
| Workspace search khi focus | `#FFFFFF` | `#161F2E` | Search header có ring/glow riêng |
| Primary hover ở hero/header | `#0042D0` | Vẫn hardcode | Hover local, chưa có semantic token |
| Logo SVG gradient | `#0052FF → #0035A0` | Không đổi | Màu cố định trong SVG |
| Wordmark gradient | `text-primary → brand-cobalt → #0042D0` | Hai điểm đầu đổi theo theme | Không phải cùng gradient của SVG |
| Announcement / Trust / Footer | `#0A2540` | Vẫn navy cố định | Chữ trắng; không thay bằng `bg-brand-navy` |
| Footer foreground | `#F0F4F8` với opacity | Không đổi | Footer thiên về typography kỹ thuật |

### 3.3. Màu trạng thái và module

Các màu này đang dùng trực tiếp qua Tailwind, **chưa có semantic status tokens trong globals.css**:

- Emerald: trạng thái thành công, verified, online; ví dụ `bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400`.
- Amber: cảnh báo, role Admin, pending; dùng nền tint + chữ đậm, không thay brand CTA.
- Rose/Red: lỗi và hành động destructive; Marketplace `danger` dùng `bg-rose-600 hover:bg-rose-700`.
- Purple/Indigo: một số nhãn AI/module và admin; Cyan: một số nhãn Asset. Đây là màu phụ theo ngữ cảnh.
- Logo đối tác giữ màu riêng khi hover: Avalanche `#E84142`, Chainlink `#375BD2`, IPFS `#65C2CB`, OpenZeppelin `#4E5EE4`.

## 4. Font và typography

### 4.1. Font contract

| Vai trò | Family / weights đã load | Biến / utility |
| --- | --- | --- |
| Heading, body, wordmark, nav | Plus Jakarta Sans: 300, 400, 500, 600, 700, 800 | Runtime `--font-body`; `font-sans`, `font-heading`, `font-body` |
| Code/hash/wallet, dữ liệu kỹ thuật, footer | JetBrains Mono: 400, 500, 600, 700 | Runtime `--font-jetbrains-mono`; `font-mono` |

Hai font được self-host qua `next/font/google`, subsets `vietnamese`, `latin`, `latin-ext`, `display: 'swap'`. Font loader chỉ đặt tại root layout. Weight cao nhất của sans là 800 (`font-extrabold`), mono là 700 (`font-bold`).

`@theme` map `--font-sans` và `--font-heading` sang `--font-body`, `--font-mono` sang `--font-jetbrains-mono`. Utility `font-body` được khai báo riêng bằng `@utility` để không tự tham chiếu biến runtime. Giữ `--font-body` và `--font-jetbrains-mono` do next/font cung cấp, không ghi đè bằng chuỗi family trong `:root`.

### 4.2. Type scale quan sát được

| Thành phần | Size / weight / rhythm |
| --- | --- |
| Landing wordmark | 24px → 27px tại `sm`, 800, tracking tight |
| Landing nav desktop | 15px, 600; active 700, tracking `-0.01em` |
| Hero H1 | `clamp(2.5rem, 5.25vw, 3.8rem)` ≈ 40–60.8px với root 16px; 800, line-height 1.12, letter-spacing `-0.025em` |
| Hero paragraph | `clamp(1rem, 2.5vw, 1.15rem)` ≈ 16–18.4px; 400, line-height 1.65, max-width 530px |
| Landing section heading | Chủ yếu 24px → 30px tại `sm`, 800, tracking tight; Trust heading 20px/700 |
| Workspace wordmark | 18px → 20px tại `sm`, 800; caption “Workspace” 9px/700 uppercase |
| Workspace page title | Tùy view 20–30px, thường 800; Marketplace PageHeader 30px → 40px tại `md` |
| Workspace sidebar item | 12px, 800; icon 16px; category label 9px uppercase |
| Label/input/body nghiệp vụ | Thường 12–15px; Marketplace label 13px/600, input 14px |
| Badge / eyebrow / metadata nhỏ | 9–12px, 600–800, thường uppercase + tracking wider/widest |
| Footer | 11px, mono |

Base typography hiện có: `antialiased`, `grayscale`, `text-rendering: optimizeLegibility`, `-webkit-text-size-adjust: 100%`, `font-synthesis-weight: none`; H1–H4 `text-wrap: balance`, paragraph `text-wrap: pretty`. Body không khai báo một font-size/line-height riêng; các component quyết định mức cụ thể.

## 5. Landing page

### 5.1. Thứ tự render thực tế

```text
Announcement bar + Header
HeroSection                 #aimatching
StatTicker
PartnersSection
HowItWorksSection           #solutions
ShowcaseSection             #products
TrustSection                #escrow
ReviewsSection              #reviews
MetricsSection              #dashboard
Footer                      #docs
```

Đây là thứ tự trong `ClientLayout`, không suy ra từ tên file. `PricingSection.tsx` tồn tại nhưng không được ghép vào landing ở nhánh này. Pricing, Products, Docs và AI Matching có view riêng. Một số hash trùng ý nghĩa tên view: `#dashboard` trên landing là section Metrics, không phải workspace route.

### 5.2. Layout và hình ảnh

- Header container `max-w-[1440px]`, padding X 16/24/32px; header landing là `relative`, **không sticky**. Announcement navy nằm phía trên, chữ 13px, badge UPDATE cobalt 10px.
- Các section chính: `max-w-[1280px] mx-auto px-6 sm:px-8`. Section thường `py-20` (80px mỗi phía); Partners/Trust `py-14` (56px).
- Hero cao tối thiểu `calc(100vh - 120px)`, content max-width 640px, căn trái; container `pt-10 pb-16`. Không có cột ảnh phải độc lập trong markup; video full background làm lớp hình ảnh.
- Headline có ngắt dòng chủ động, nhấn gradient cobalt → primary text và một dòng cobalt; mô tả max-width 530px.
- CTA hero: `px-8 py-4`, 14px/700, radius 12px; primary cobalt với shadow xanh, secondary card nền sáng và border nhẹ. Mobile xếp dọc, từ `sm` xếp ngang.
- How It Works: grid 1 → 2 → 4 cột tại base/`sm`/`lg`, gap 24px; card padding 24px, radius 16px.
- Trust là dải navy cố định, chữ trắng, icon cobalt, grid 1/2/4 cột. Metrics dùng grid 2 → 4 cột.
- Footer navy cố định, mono nhỏ, mobile căn giữa, từ `md` bố cục ngang/căn trái.
- SVG brand là lục giác viền dày với các lớp hình học bên trong; tái sử dụng `LogoSVG`, không tự thay logo bằng icon Lucide.

### 5.3. Navigation

Desktop nav hiển thị từ `lg` (1024px): AI Matching, Dashboard nếu có session, Products, Solutions, Pricing, Docs, Admin nếu role admin. Chữ mặc định `text-text-primary/80`; hover cobalt. Active: cobalt, weight 700, underline 2.5px bo tròn, spring `stiffness: 350, damping: 25`.

Bên phải có nút theme tròn 32/36px, language pill, login hoặc profile/logout. Mobile dùng drawer phải `width: min(88vw, 360px)`, `height: 100dvh`, backdrop navy/40 + blur 4px; không phải tab bar workspace.

Navigation hiện điều khiển **state/callback trong ClientLayout**, thường gọi `preventDefault()`. Không giả định `/products`, `/pricing`, `/dashboard` là các App Router page đã tồn tại: route nguồn chính hiện là `app/page.tsx` render `ClientLayout`. Khi tích hợp trong repo, dùng callback của host hiện tại.

## 6. Workspace

### 6.1. Shell

```text
DashboardHeader (sticky top-0, h-16, z-50)
├─ Logo Prova + Workspace
├─ Search (desktop từ md, max-w-lg; focus dropdown)
└─ Cart / Notification / Theme / Language / Profile

DashboardView
├─ Sidebar (256px; từ lg; nền white / #121824)
│  ├─ Role switcher Client / Free
│  ├─ Menu theo role
│  ├─ Nhóm Chợ tài sản số
│  ├─ Theme toggle
│  └─ Profile
└─ Content (flex-1, min-w-0)
   ├─ Mobile role switcher + quick tabs (< lg)
   ├─ Breadcrumb + role + network badge (desktop)
   └─ Main: max-width 1280px, padding 16/24/32px
```

Sidebar hiện là flex column thông thường, không có `fixed`/`sticky` riêng. Content có `overflow-y-auto`, nhưng wrapper dùng `min-h-screen`, không phải shell khóa chiều cao viewport. Footer marketing ẩn khi view là dashboard/admin/onboarding.

Admin là nhánh riêng: `DashboardView` trả về `AdminWorkspaceView`; container max-width 1600px, desktop grid 12 cột với sidebar 2 cột và content 10 cột. Không áp sidebar 256px của Client/Freelancer cho mọi màn hình admin.

### 6.2. Sidebar và state

- Menu button `px-4 py-2.5 rounded-xl text-xs font-extrabold`, icon 16px, gap icon/text 12px, khoảng giữa item 4px.
- Active `bg-brand-cobalt text-white shadow-sm`; inactive `text-text-muted hover:text-text-primary hover:bg-bg-secondary/60`.
- Client: đăng/quản lý Job, AI Matching, projects, contracts, messages, spending, wallet, report, Escrow, transactions, Disputes, settings.
- Freelancer: Job recommendations/list, projects, contracts, messages, profile/portfolio, wallet/report, Escrow, transactions, Disputes, settings.
- Asset Hub là nhóm bổ sung: marketplace/orders/ownership và các mục seller nếu được phép. Visibility role không thay thế authorization API.
- Mobile hiện chỉ có một tập **quick tabs**, cuộn ngang, size 10px, radius 8px; không chứa đầy đủ mọi mục desktop.
- Role switcher hiện dùng `bg-blue-600` cho active, khác semantic `brand-cobalt`.

### 6.3. Content, card và form

Tiêu đề căn trái, subtitle muted, actions ở bên phải trên desktop; mobile chuyển thành cột. Grid thường gap 16/24px, các KPI có 2/4 cột tùy màn hình. Form chia nhóm bằng card, label phía trên input, hint/error phía dưới.

Các biến thể radius đang có: `rounded-lg` 8px (tab nhỏ), `rounded-xl` 12px (button/input/sidebar), `rounded-2xl` 16px (card/dropdown), `rounded-[1.25rem]` 20px (Marketplace card), `rounded-3xl` 24px (panel lớn), `rounded-full` (pill/avatar). Đây là tập giá trị quan sát được, chưa phải radius tokens trong globals.css.

Marketplace có primitives nên tái sử dụng: `Button` (primary/dark/secondary/ghost/danger, height 32/40/48px), `PageHeader`, `Field`, `Segmented`, `ErrorBox`, `EmptyState`, `Shimmer`, `GridSkeleton`. Loading button có spinner và disabled; error có thông điệp/retry; skeleton dùng shimmer 1.6s. Không coi dữ liệu demo trong các workspace view là bằng chứng chức năng backend đã hoạt động.

## 7. CSS, responsive và motion

### 7.1. Vai trò của globals.css

File hiện làm sáu việc: import Tailwind v4 → khai báo variant dark theo class → định nghĩa raw tokens light/dark → map tokens bằng `@theme`/`@utility` → base typography → scrollbar/shimmer.

Scrollbar WebKit rộng 8px, thumb dùng `--border-primary`, bo pill, hover chuyển `--text-muted`. Không có hệ token spacing/radius/shadow riêng trong globals.css; phần đó nằm chủ yếu ở utility classes trong component.

Video tokens tồn tại: opacity light/dark 0.15/0.35, overlay `#FCFDFE`/`#090E1A`, gradient ngang có stop 20%/50%/100%, gradient lên trên 10%/100%. **Hero hiện không áp các biến này**: `<video>` dùng `opacity-100`, không render overlay gradient từ các token trên. Vì vậy không mô tả video hiện tại là mờ 15% hoặc 35%.

### 7.2. Breakpoints đang sử dụng

Không thấy config breakpoint tùy biến trong phạm vi khảo sát; dùng defaults Tailwind v4:

| Breakpoint | Min-width | Vai trò quan sát được |
| --- | --- | --- |
| base | dưới 640px | Hero CTA dọc; landing drawer; workspace quick tabs |
| `sm` | 640px | CTA ngang, padding/font lớn hơn, một số grid 2 cột |
| `md` | 768px | Workspace desktop search xuất hiện, header nội dung đổi ngang |
| `lg` | 1024px | Marketing nav và workspace sidebar xuất hiện; một số grid 4 cột |
| `xl` | 1280px | Nav gap 28px, search shortcut/network badge ở một số vị trí |
| `2xl` | 1536px | Một số nút phụ trong header có session |

### 7.3. Motion thực tế

- Thư viện `motion/react`, không phải GSAP.
- Hero: fade + Y 22px → 0, duration 0.65s, stagger 0.12s, delay children 0.05s, easing `[0.215, 0.61, 0.355, 1]`.
- Landing ticker: chuyển động lặp tuyến tính 28s.
- Nav active underline: spring; drawer backdrop fade 0.3s, drawer slide 0.45s.
- Workspace đổi subview: fade + Y ±15px, thường 0.35s, `AnimatePresence mode="wait"`.
- Hover/toggle phổ biến 150–300ms; hover logo scale 1.05, active button scale 0.95/0.98; badge trạng thái có pulse/ping.

### 7.4. Điểm cần phân biệt khi AI tái sử dụng

Đây là các giới hạn hoặc đề xuất kiểm tra, **không phải thay đổi đã được triển khai**:

1. Theme tokens và workspace local surfaces chưa thống nhất. Khi sửa màn hình cũ, giữ palette vùng đó; khi muốn chuẩn hóa toàn app, xử lý như một thay đổi riêng.
2. Một số nhãn 9–10px khá nhỏ; cân nhắc tăng readability khi thiết kế nội dung mới. Nhiều vùng đang `select-none`; dữ liệu cần copy như hash/address nên cho chọn/copy.
3. CTA chữ trắng trên dark cobalt `#3B82F6` cần kiểm tra contrast ở size thực tế; không mặc định mọi tổ hợp token đạt yêu cầu accessibility.
4. Kiểm tra focus-visible, keyboard, drawer focus management và reduced-motion. Source khảo sát chưa cho thấy một chính sách reduced-motion toàn app.
5. Nav scrollspy quan sát `service/solutions/pricing/docs`; một số ID không có trên landing đang render. Active state phụ thuộc cả view và section; không sao chép danh sách ID này mà bỏ đối chiếu DOM.
6. `DashboardHeader` có callbacks điều hướng search, nhưng nơi gọi trong `ClientLayout` chưa truyền `setActiveSidebar`/`setUserRole`; UI search hiện không tự chứng minh điều hướng subview hoạt động.
7. Nội dung marketing chứa các claim chứng nhận, số liệu và Arbitrum L2, trong khi nguyên tắc dự án ghi Avalanche. Chỉ tham chiếu phong cách trình bày; lấy nội dung mạng/claim từ cấu hình và bằng chứng đã được duyệt, không mặc định các câu demo là sự thật production.

## 8. Code mẫu font — RootLayout rút gọn

Mẫu dành cho Next.js App Router trong repo này, tái sử dụng `globals.css` và `Providers` hiện có. Giữ `metadata` và head entries khác của layout production khi tích hợp; không tạo font loader thứ hai trong component nav. Script dưới đây giữ logic theme trước first paint của source.

```tsx
import type { ReactNode } from 'react';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import Providers from './providers';

const sans = Plus_Jakarta_Sans({
  subsets: ['vietnamese', 'latin', 'latin-ext'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-body',
  display: 'swap',
});

const mono = JetBrains_Mono({
  subsets: ['vietnamese', 'latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{
          __html: `(function(){try{if(localStorage.getItem('theme')==='dark'){document.documentElement.classList.add('dark');}}catch(e){}})();`,
        }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

Mapping CSS dưới đây đã có trong `globals.css`; dùng để hiểu contract, không append thêm lần nữa. Palette chính dùng bảng phần 3.

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));

@theme {
  --font-sans: var(--font-body);
  --font-heading: var(--font-body);
  --font-mono: var(--font-jetbrains-mono);
}

@utility font-body {
  font-family: var(--font-body);
}

body {
  font-family: var(--font-body);
  background-color: var(--bg-primary);
  color: var(--text-primary);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  -webkit-text-size-adjust: 100%;
  font-synthesis-weight: none;
}

h1, h2, h3, h4 { text-wrap: balance; }
p { text-wrap: pretty; }
```

## 9. Code mẫu navigation landing

**Mẫu tham chiếu, không thay Header production.** Giữ wordmark/font/token/active underline và callbacks thay view. Để dễ đọc, mẫu bỏ announcement, auth/session và language selector; mobile dùng menu inline thay drawer production. Theme do host quản lý. `solutions` phải được host xử lý scroll về section; các view khác dùng state hiện tại. Mẫu thêm focus-visible và nút menu có `aria-expanded`; không tạo route giả.

```tsx
'use client';

import { useState } from 'react';
import { Menu, X, Moon, Sun } from 'lucide-react';
import { LogoSVG } from '@/app/components/shared/LogoSVG';

type View = 'landing' | 'aimatching' | 'products' | 'solutions' | 'pricing' | 'docs';
type Props = {
  active: View;
  theme: 'light' | 'dark';
  onNavigate: (view: View) => void;
  onToggleTheme: () => void;
  onLogin: () => void;
};

const links: { id: Exclude<View, 'landing'>; label: string }[] = [
  { id: 'aimatching', label: 'AI Matching' },
  { id: 'products', label: 'Sản phẩm' },
  { id: 'solutions', label: 'Giải pháp' },
  { id: 'pricing', label: 'Bảng giá' },
  { id: 'docs', label: 'Tài liệu' },
];

export default function LandingNavReference({
  active, theme, onNavigate, onToggleTheme, onLogin,
}: Props) {
  const [open, setOpen] = useState(false);
  const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary';

  const navigate = (view: View) => {
    onNavigate(view);
    setOpen(false);
  };

  const renderLinks = () => links.map(({ id, label }) => (
    <button
      key={id}
      type="button"
      onClick={() => navigate(id)}
      aria-current={active === id ? 'page' : undefined}
      className={`relative rounded-sm px-1.5 py-1.5 text-left text-[15px] tracking-[-0.01em] whitespace-nowrap transition-colors ${focus} ${active === id ? 'font-bold text-brand-cobalt' : 'font-semibold text-text-primary/80 hover:text-brand-cobalt'}`}
    >
      {label}
      {active === id && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-brand-cobalt" />}
    </button>
  ));

  return (
    <header className="relative z-30 bg-bg-primary text-text-primary">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-4 sm:gap-5 sm:px-6 sm:py-5 lg:px-8">
        <button type="button" onClick={() => navigate('landing')} aria-label="Prova — Trang chủ" className={`group flex shrink-0 items-center gap-2.5 rounded-lg sm:gap-3 ${focus}`}>
          <LogoSVG className="h-8 w-8 transition-transform group-hover:scale-105 sm:h-9 sm:w-9" />
          <span className="bg-gradient-to-r from-text-primary via-brand-cobalt to-[#0042D0] bg-clip-text font-heading text-2xl font-extrabold tracking-tight text-transparent sm:text-[27px]">Prova</span>
        </button>

        <nav aria-label="Điều hướng chính" className="hidden flex-1 items-center justify-center gap-5 lg:flex xl:gap-7">
          {renderLinks()}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button type="button" onClick={onToggleTheme} aria-label={theme === 'light' ? 'Bật chế độ tối' : 'Bật chế độ sáng'} className={`flex h-8 w-8 items-center justify-center rounded-full border border-border-primary bg-bg-card shadow-sm hover:border-brand-cobalt/40 sm:h-9 sm:w-9 ${focus}`}>
            {theme === 'light' ? <Moon aria-hidden="true" className="h-4 w-4" /> : <Sun aria-hidden="true" className="h-4 w-4 text-amber-400" />}
          </button>
          <button type="button" onClick={onLogin} className={`hidden rounded-full bg-brand-cobalt px-5 py-2 text-[15px] font-bold text-white transition-colors hover:bg-[#0042D0] sm:block ${focus}`}>Đăng nhập</button>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="reference-mobile-nav" aria-label={open ? 'Đóng menu' : 'Mở menu'} className={`rounded-full p-2 hover:bg-bg-secondary lg:hidden ${focus}`}>
            {open ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="reference-mobile-nav" aria-label="Điều hướng di động" onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }} className="flex flex-col gap-2 border-t border-border-primary px-6 py-4 lg:hidden">
          {renderLinks()}
          <button type="button" onClick={() => { setOpen(false); onLogin(); }} className={`mt-2 rounded-xl bg-brand-cobalt px-4 py-3 text-sm font-bold text-white ${focus}`}>Đăng nhập</button>
        </nav>
      )}
    </header>
  );
}
```

`LogoSVG` trong source có gradient ID cố định `logoGrad`. Khi dựng nhiều bản logo trong cùng DOM, kiểm tra ID SVG; nếu cần sửa component, dùng ID riêng cho từng instance. Mẫu trên chỉ render một logo.

## 10. Code mẫu workspace sidebar + mobile quick nav

**Mẫu tập trung vào style**, rút gọn menu Client. Nhận state/callback từ host; không thêm auth, role switching, router hoặc business logic. Header thật tái sử dụng `DashboardHeader`. Khác bản production: mẫu mobile chỉ chứa bốn mục trong cùng danh sách và thêm focus/ARIA; production có danh sách theo role như phần 6.

```tsx
'use client';

import { Briefcase, Sparkles, FileText, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type Tab = 'post-job' | 'ai-matching' | 'contracts' | 'wallet';
type Props = { active: Tab; onChange: (tab: Tab) => void };

const items: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'post-job', label: 'Đăng Job mới', icon: Briefcase },
  { id: 'ai-matching', label: 'AI Matching Engine', icon: Sparkles },
  { id: 'contracts', label: 'Quản lý Hợp đồng', icon: FileText },
  { id: 'wallet', label: 'Ví & Thanh toán', icon: Wallet },
];

export default function WorkspaceNavReference({ active, onChange }: Props) {
  const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt focus-visible:ring-offset-2 focus-visible:ring-offset-bg-card';
  const state = (id: Tab) => active === id
    ? 'bg-brand-cobalt text-white shadow-sm'
    : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60';

  return (
    <>
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border-primary/60 bg-white dark:bg-[#121824] lg:flex">
        <nav aria-label="Workspace" className="flex-1 space-y-1 px-4 py-4">
          {items.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={active === id ? 'page' : undefined} onClick={() => onChange(id)} className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-xs font-extrabold transition-colors duration-200 ${state(id)} ${focus}`}>
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <nav aria-label="Workspace di động" className="flex w-full gap-1.5 overflow-x-auto border-b border-border-primary/60 bg-white px-4 py-2.5 dark:bg-[#121824] lg:hidden">
        {items.map(({ id, label }) => (
          <button key={id} type="button" aria-current={active === id ? 'page' : undefined} onClick={() => onChange(id)} className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold ${state(id)} ${focus}`}>
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}
```

Host bố trí wrapper `flex flex-col lg:flex-row` trên canvas `bg-[#F4F6F9] dark:bg-[#0D111A]`; sibling content dùng `min-w-0 flex-1`, main `max-w-[1280px] mx-auto p-4 sm:p-6 lg:p-8`. Mẫu navigation không tự render main/header; props của host phải cập nhật view thực tế.

## 11. Prompt dùng ngay cho AI khác

```text
Đọc docs/ui/PROVA_UI_REFERENCE.md trước khi tạo/sửa UI Prova.
Chọn ngữ cảnh landing hoặc workspace; giữ bố cục và active navigation của ngữ cảnh đó.
Dùng palette semantic trong globals.css; giữ local workspace surfaces khi sửa màn hình cũ.
Font: Plus Jakarta Sans 300–800 cho chữ; JetBrains Mono 400–700 cho dữ liệu kỹ thuật.
Tái sử dụng LogoSVG, Header/DashboardHeader và marketplace/ui.tsx khi phù hợp.
Điều hướng theo callbacks/state hiện có trong ClientLayout; xác minh route trước khi tạo link.
Đọc source hiện tại nếu khác snapshot. Nội dung business/mạng/claim phải lấy từ dữ liệu đã duyệt.
Kiểm tra cả light/dark, desktop/mobile, focus bàn phím và tiếng Việt có dấu.
```

## 12. Checklist trước khi giao UI

- [ ] Đúng context: marketing header/section hoặc workspace header/sidebar/content.
- [ ] Chữ dùng font variables của root layout; sans ≤800, mono ≤700.
- [ ] Theme trên `<html>`; trạng thái lấy từ storage chỉ đồng bộ sau mount.
- [ ] Màu nền/chữ/border theo đúng palette của vùng; active cobalt có chủ đích.
- [ ] Logo dùng SVG nguồn; kích thước và gradient đúng vùng sử dụng.
- [ ] Có hover, focus-visible, active, disabled/loading nếu màn hình cần.
- [ ] Mobile nav vẫn truy cập được; layout không tràn ngang ngoài vùng cuộn chủ động.
- [ ] Link/callback mở đúng view; ID section thực sự tồn tại.
- [ ] Text dài, tiếng Việt, error/empty/loading không làm vỡ bố cục.
- [ ] Claim và dữ liệu demo được phân biệt với dữ liệu xác thực.

**Bản xuất này chỉ thêm tài liệu. Các code block là tham chiếu để AI tích hợp có chủ đích; UI và globals.css production chưa được chỉnh sửa.**
