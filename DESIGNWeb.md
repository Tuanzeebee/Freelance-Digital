# DESIGN.md — FDASmart Web App (Next.js)

> File này là **nguồn sự thật duy nhất** về UI/UX cho web Next.js.
> Claude PHẢI đọc file này trước khi viết bất kỳ component nào.
> Mọi màu, font, spacing, radius lấy từ đây — dùng Tailwind class chuẩn.
> Web có thêm một số pattern riêng (sidebar, hover states, wider layout).

---

## 1. BRAND IDENTITY

```
Tên app:     FDASmart
Tagline:     Freelance Digital Assets Smart & Secure
Version:     Web App (Desktop-first, responsive mobile)
Cảm giác:   Hiện đại · Chuyên nghiệp · Web3 · Tối giản · Châu Á
```

---

## 2. TAILWIND CONFIG

```javascript
// tailwind.config.ts
import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Primary
        primary: {
          DEFAULT: '#3B5BFF',
          50:  '#EEF1FF',
          100: '#E0E5FF',
          200: '#C1CBFF',
          300: '#95A4FF',
          400: '#6577FF',
          500: '#3B5BFF',  // DEFAULT
          600: '#2440F0',
          700: '#1A30D6',
          800: '#1526B0',
          900: '#0E1A80',
        },
        secondary: {
          DEFAULT: '#8A4DFF',
          50:  '#F3EEFF',
          100: '#E8DCFF',
          500: '#8A4DFF',
          600: '#7234F0',
          700: '#5C22D6',
        },

        // Background
        'bg-dark':   '#070B2D',
        'bg-light':  '#F6F7FB',
        surface:     '#FFFFFF',
        'surface-2': '#F6F7FB',

        // Semantic
        success: '#19C37D',
        warning: '#FFB020',
        error:   '#EF4444',

        // Text
        'text-primary':   '#101426',
        'text-secondary': '#6B7280',
        'text-hint':      '#B0B7C3',
        'text-on-dark':   '#FFFFFF',
        'text-on-dark-sub': '#B8C0E0',

        // Border
        border:       '#E5E7EB',
        'border-focus': '#3B5BFF',
        divider:      '#F0F1F5',

        // Match score
        'match-high': '#19C37D',
        'match-mid':  '#3B5BFF',
        'match-low':  '#FFB020',

        // Blockchain status
        'tx-pending':   '#FFB020',
        'tx-confirmed': '#19C37D',
        'tx-failed':    '#EF4444',
      },

      fontFamily: {
        sans: ['Inter', 'SF Pro Display', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Courier New', 'monospace'],
      },

      fontSize: {
        'display':  ['32px', { lineHeight: '1.2', fontWeight: '800', letterSpacing: '-0.5px' }],
        'heading-xl':['28px', { lineHeight: '1.3', fontWeight: '700', letterSpacing: '-0.3px' }],
        'heading-lg':['22px', { lineHeight: '1.3', fontWeight: '700', letterSpacing: '-0.2px' }],
        'heading-md':['18px', { lineHeight: '1.4', fontWeight: '700' }],
        'heading-sm':['16px', { lineHeight: '1.4', fontWeight: '600' }],
        'body-lg':   ['16px', { lineHeight: '1.6', fontWeight: '400' }],
        'body-md':   ['14px', { lineHeight: '1.5', fontWeight: '400' }],
        'body-sm':   ['12px', { lineHeight: '1.4', fontWeight: '400' }],
        'label-lg':  ['14px', { lineHeight: '1.4', fontWeight: '600' }],
        'label-md':  ['13px', { lineHeight: '1.4', fontWeight: '600' }],
        'label-sm':  ['11px', { lineHeight: '1.4', fontWeight: '600', letterSpacing: '0.2px' }],
        'price':     ['16px', { lineHeight: '1.4', fontWeight: '700' }],
        'price-lg':  ['20px', { lineHeight: '1.3', fontWeight: '800' }],
        'price-xl':  ['28px', { lineHeight: '1.2', fontWeight: '800' }],
      },

      borderRadius: {
        'xs':   '6px',
        'sm':   '8px',
        'md':   '12px',
        'lg':   '16px',
        'xl':   '20px',
        '2xl':  '24px',
        'pill': '9999px',
      },

      boxShadow: {
        'card':     '0 4px 12px rgba(16, 20, 38, 0.06)',
        'card-hover':'0 6px 20px rgba(59, 91, 255, 0.12)',
        'button':   '0 6px 16px rgba(59, 91, 255, 0.30)',
        'nft-glow': '0 0 30px 5px rgba(138, 77, 255, 0.50)',
        'dropdown': '0 8px 24px rgba(16, 20, 38, 0.10)',
        'modal':    '0 16px 48px rgba(16, 20, 38, 0.16)',
      },

      backgroundImage: {
        'gradient-primary': 'linear-gradient(135deg, #3B5BFF 0%, #8A4DFF 100%)',
        'gradient-primary-h': 'linear-gradient(90deg, #3B5BFF 0%, #8A4DFF 100%)',
        'gradient-dark':    'linear-gradient(135deg, #1A1F5E 0%, #2D1B69 100%)',
        'gradient-onboard': 'linear-gradient(180deg, #070B2D 0%, #1A0A3D 100%)',
        'gradient-nft':     'linear-gradient(135deg, #1A1F5E 0%, #3B2080 100%)',
        'gradient-card':    'linear-gradient(135deg, #3B5BFF 0%, #8A4DFF 100%)',
      },

      spacing: {
        '4.5': '18px',
        '18':  '72px',
        '22':  '88px',
      },

      transitionDuration: {
        DEFAULT: '150ms',
        normal:  '250ms',
        slow:    '400ms',
      },
    },
  },
  plugins: [],
}

export default config
```

---

## 3. CSS VARIABLES (globals.css)

```css
/* src/styles/globals.css */
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --color-primary:        #3B5BFF;
    --color-secondary:      #8A4DFF;
    --color-bg-light:       #F6F7FB;
    --color-surface:        #FFFFFF;
    --color-text-primary:   #101426;
    --color-text-secondary: #6B7280;
    --color-border:         #E5E7EB;
    --color-success:        #19C37D;
    --color-warning:        #FFB020;
    --color-error:          #EF4444;

    /* Layout */
    --sidebar-width:    260px;
    --header-height:    64px;
    --content-max-width: 1280px;
  }

  * {
    @apply border-border;
  }

  body {
    @apply bg-bg-light text-text-primary font-sans antialiased;
    font-feature-settings: "cv02", "cv03", "cv04", "cv11";
  }

  /* Scrollbar styling */
  ::-webkit-scrollbar { width: 6px; height: 6px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #E5E7EB; border-radius: 9999px; }
  ::-webkit-scrollbar-thumb:hover { background: #B0B7C3; }
}

@layer components {
  /* Primary gradient button */
  .btn-primary {
    @apply bg-gradient-primary text-white font-semibold rounded-pill
           px-6 py-3 shadow-button transition-all duration-150
           hover:opacity-90 hover:shadow-lg active:scale-[0.98]
           disabled:opacity-50 disabled:cursor-not-allowed;
  }

  /* Secondary outlined button */
  .btn-secondary {
    @apply bg-surface text-text-primary font-semibold rounded-pill
           px-6 py-3 border border-border transition-all duration-150
           hover:border-primary hover:text-primary active:scale-[0.98];
  }

  /* Ghost button */
  .btn-ghost {
    @apply bg-transparent text-text-secondary font-medium rounded-lg
           px-4 py-2 transition-all duration-150
           hover:bg-surface-2 hover:text-text-primary;
  }

  /* Standard card */
  .card {
    @apply bg-surface rounded-lg shadow-card border border-border/50
           transition-shadow duration-normal;
  }

  .card-hover {
    @apply card hover:shadow-card-hover;
  }

  /* Dark gradient card */
  .card-dark {
    @apply bg-gradient-dark rounded-xl text-white;
  }

  /* Skill chip */
  .chip {
    @apply inline-flex items-center px-3 py-1.5 rounded-pill
           bg-surface-2 border border-border text-label-md
           text-text-secondary text-sm font-medium;
  }

  /* Category badge */
  .badge-category {
    @apply inline-flex items-center px-3 py-1 rounded-pill
           bg-primary/10 text-primary text-label-sm font-semibold;
  }

  /* Verified badge */
  .badge-verified {
    @apply inline-flex items-center gap-1 px-2.5 py-1 rounded-pill
           bg-success/10 text-success text-label-sm font-semibold;
  }

  /* Match score badge */
  .badge-match-high { @apply inline-flex items-center px-2 py-0.5 rounded-pill bg-match-high/10 text-match-high text-label-sm font-semibold; }
  .badge-match-mid  { @apply inline-flex items-center px-2 py-0.5 rounded-pill bg-match-mid/10  text-match-mid  text-label-sm font-semibold; }
  .badge-match-low  { @apply inline-flex items-center px-2 py-0.5 rounded-pill bg-match-low/10  text-match-low  text-label-sm font-semibold; }

  /* Price text */
  .price-text       { @apply text-primary font-bold; }
  .price-text-lg    { @apply text-primary font-extrabold text-xl; }
  .price-text-xl    { @apply text-primary font-extrabold text-2xl; }

  /* Mono text (address, hash) */
  .mono-text        { @apply font-mono text-text-secondary text-sm tracking-wide; }
  .mono-text-sm     { @apply font-mono text-text-secondary text-xs; }

  /* Input field */
  .input-field {
    @apply w-full px-4 py-3 bg-surface border border-border rounded-lg
           text-text-primary text-body-md placeholder:text-text-hint
           focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20
           transition-all duration-150;
  }

  /* Section header */
  .section-header {
    @apply flex items-center justify-between mb-4;
  }

  .section-title {
    @apply text-heading-md text-text-primary;
  }

  .section-link {
    @apply text-label-md text-primary hover:underline cursor-pointer;
  }
}
```

---

## 4. LAYOUT SYSTEM

### Desktop Layout (Main App)

```
┌─────────────────────────────────────────────────┐
│  TOPBAR (height: 64px, sticky, white, shadow)   │
│  [Logo] [Nav links] [Search] [Wallet] [Avatar]  │
├──────────────┬──────────────────────────────────┤
│  SIDEBAR     │  MAIN CONTENT                   │
│  (260px)     │  (max-width: 1280px, centered)  │
│  fixed left  │  padding: 0 32px                │
│              │                                  │
│  Nav items   │  Page content                   │
│  + sub nav   │                                  │
└──────────────┴──────────────────────────────────┘
```

```
Web-specific breakpoints:
  Mobile:  < 768px  → no sidebar, bottom nav
  Tablet:  768-1024 → sidebar collapsed (icons only, 72px)
  Desktop: > 1024px → sidebar expanded (260px)
  Wide:    > 1440px → content max-width 1280px, centered
```

### Grid System

```css
/* Content grids */
.grid-assets:    grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5
.grid-jobs:      grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5
.grid-freelancers: grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5
.grid-stats:     grid-cols-2 md:grid-cols-4 gap-4
```

---

## 5. COMPONENT LIBRARY

### 5.1 Topbar (Web-specific)

```tsx
// Không có trên mobile app, chỉ có web
// Height: 64px, sticky, white, border-bottom

<header className="h-16 bg-surface border-b border-border sticky top-0 z-50 flex items-center px-6">
  {/* Logo */}
  <div className="flex items-center gap-2 mr-8">
    <FDASmartIcon className="w-8 h-8" />
    <span className="text-heading-sm text-primary font-extrabold">FDASmart</span>
  </div>

  {/* Nav links — desktop */}
  <nav className="hidden lg:flex items-center gap-1 flex-1">
    {navItems.map(item => (
      <NavLink key={item.href} href={item.href}
        className="px-4 py-2 rounded-lg text-label-md text-text-secondary
                   hover:bg-surface-2 hover:text-text-primary transition-colors"
        activeClassName="bg-primary/10 text-primary"
      />
    ))}
  </nav>

  {/* Right actions */}
  <div className="flex items-center gap-3 ml-auto">
    <SearchBar className="hidden md:flex" />
    <NotificationBell hasDot />
    <WalletButton />  {/* Connect Wallet */}
    <UserAvatar />
  </div>
</header>
```

### 5.2 Sidebar (Web-specific)

```tsx
// Width expanded: 260px | Collapsed: 72px
// Background: white, border-right

<aside className="w-[260px] bg-surface border-r border-border h-full flex flex-col">
  {/* Nav items */}
  <nav className="flex-1 p-3 space-y-1">
    {navItems.map(item => (
      <SidebarItem key={item.href}
        icon={item.icon}
        label={item.label}
        href={item.href}
        // Active style:
        // bg-primary/10 text-primary font-semibold
        // Inactive style:
        // text-text-secondary hover:bg-surface-2
      />
    ))}
  </nav>

  {/* Bottom: wallet info */}
  <div className="p-4 border-t border-border">
    <WalletInfoCard />
  </div>
</aside>
```

### 5.3 Buttons

```tsx
// PRIMARY BUTTON
<button className="btn-primary">
  Bắt đầu ngay
</button>

// With icon
<button className="btn-primary flex items-center gap-2">
  <PlusIcon className="w-4 h-4" />
  Đăng asset mới
</button>

// SECONDARY BUTTON
<button className="btn-secondary">Lưu dự án</button>

// GHOST BUTTON
<button className="btn-ghost">Xem tất cả</button>

// ICON BUTTON
<button className="w-9 h-9 rounded-lg flex items-center justify-center
                   text-text-secondary hover:bg-surface-2 hover:text-text-primary
                   transition-colors duration-150">
  <ShareIcon className="w-5 h-5" />
</button>

// SIZES:
// sm: px-4 py-2 text-sm
// md: px-6 py-3 text-sm (DEFAULT)
// lg: px-8 py-4 text-base
```

### 5.4 Cards

```tsx
// STANDARD CARD
<div className="card p-5">
  {children}
</div>

// HOVERABLE CARD (marketplace items)
<div className="card-hover p-5 cursor-pointer">
  {children}
</div>

// DARK GRADIENT CARD (hero, banner)
<div className="card-dark p-6">
  {children}
</div>

// STAT CARD (dashboard)
<div className="card p-5">
  <div className="text-body-sm text-text-secondary mb-1">{label}</div>
  <div className="price-text-xl">{value}</div>
  <div className="flex items-center gap-1 mt-2">
    <TrendIcon className={trend > 0 ? 'text-success' : 'text-error'} />
    <span className="text-body-sm text-text-secondary">{trendText}</span>
  </div>
</div>
```

### 5.5 Asset Card (Marketplace)

```tsx
// Web card — rộng hơn mobile, có hover state

<div className="card-hover rounded-xl overflow-hidden cursor-pointer group">
  {/* Image */}
  <div className="relative h-48 bg-surface-2 overflow-hidden">
    <Image
      src={asset.previewUrl}
      alt={asset.title}
      fill
      className="object-cover group-hover:scale-105 transition-transform duration-normal"
    />
    {/* Asset type badge - top left */}
    <div className="absolute top-3 left-3">
      <span className="badge-category">{asset.assetType}</span>
    </div>
    {/* Bookmark - top right */}
    <button className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/80
                       backdrop-blur-sm flex items-center justify-center
                       hover:bg-white transition-colors">
      <BookmarkIcon className="w-4 h-4 text-text-secondary" />
    </button>
  </div>

  {/* Content */}
  <div className="p-4">
    <h3 className="text-heading-sm line-clamp-2 mb-2">{asset.title}</h3>

    {/* Seller info */}
    <div className="flex items-center gap-2 mb-3">
      <Avatar src={seller.avatar} size={20} />
      <span className="text-body-sm text-text-secondary">{seller.name}</span>
      <StarRating rating={seller.rating} size="sm" />
    </div>

    {/* Price + NFT */}
    <div className="flex items-center justify-between">
      <span className="price-text text-price-lg">{formatPrice(asset.price)} USDC</span>
      {asset.tokenId && (
        <div className="flex items-center gap-1 text-success">
          <CheckIcon className="w-3.5 h-3.5" />
          <span className="text-label-sm">NFT #{asset.tokenId}</span>
        </div>
      )}
    </div>
  </div>
</div>
```

### 5.6 AI Match Result (Web — Table style)

```tsx
// Web có đủ không gian → dùng table/list layout rộng hơn mobile

<div className="space-y-3">
  {matches.map((match, idx) => (
    <div key={match.id}
      className="card-hover p-4 flex items-center gap-4 cursor-pointer">

      {/* Rank */}
      <span className="w-6 text-body-sm text-text-hint font-bold">{idx + 1}</span>

      {/* Avatar */}
      <Avatar src={match.avatar} size={48} />

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-heading-sm">{match.name}</span>
          {match.isVerified && <VerifiedBadge />}
        </div>
        <div className="flex items-center gap-3">
          <MatchScoreBadge score={match.score} />
          <StarRating rating={match.rating} />
          <span className="text-body-sm text-text-secondary">
            {match.completedJobs} dự án
          </span>
        </div>
      </div>

      {/* Skills — web có không gian hiện thêm */}
      <div className="hidden md:flex items-center gap-2 flex-wrap max-w-[200px]">
        {match.topSkills.slice(0, 3).map(skill => (
          <span key={skill} className="chip text-xs">{skill}</span>
        ))}
      </div>

      {/* Price */}
      <div className="text-right">
        <div className="price-text text-price">{match.price} USDC</div>
        <div className="text-body-sm text-text-secondary">/dự án</div>
      </div>

      <ChevronRightIcon className="w-5 h-5 text-text-hint flex-shrink-0" />
    </div>
  ))}
</div>
```

### 5.7 NFT Info Card (Web)

```tsx
// Web layout — 2 columns: info left, timeline right

<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
  {/* Left: NFT info */}
  <div className="card p-6">
    {/* NFT Banner */}
    <div className="bg-gradient-nft rounded-xl h-48 flex items-center justify-center mb-6">
      <NFTHexagonIcon className="w-24 h-24 drop-shadow-[0_0_30px_rgba(138,77,255,0.8)]" />
    </div>

    {/* Info rows */}
    <div className="space-y-4">
      {infoRows.map(row => (
        <div key={row.label} className="flex items-start justify-between py-3 border-b border-divider last:border-0">
          <span className="text-body-md text-text-secondary">{row.label}</span>
          <div className="text-right">{row.value}</div>
        </div>
      ))}
    </div>
  </div>

  {/* Right: Timeline */}
  <div className="card p-6">
    <h3 className="section-title mb-4">Lịch sử chuyển nhượng</h3>
    <TransferTimeline events={transferHistory} />

    <div className="mt-6 pt-4 border-t border-divider">
      <button className="btn-secondary w-full flex items-center justify-center gap-2">
        <ExternalLinkIcon className="w-4 h-4" />
        Xem trên Polygon Explorer
      </button>
    </div>
  </div>
</div>
```

### 5.8 Transaction Status (Web)

```tsx
// Hiển thị trên Toast notification (top-right) hoặc inline

// Toast variant (react-hot-toast hoặc sonner)
<div className="flex items-center gap-3 p-4 bg-surface rounded-xl shadow-dropdown
                border border-border max-w-sm">
  {status === 'pending' && <Spinner className="text-warning" />}
  {status === 'confirmed' && <CheckCircleIcon className="text-success w-5 h-5" />}
  {status === 'failed' && <XCircleIcon className="text-error w-5 h-5" />}

  <div className="flex-1 min-w-0">
    <p className="text-label-lg">{title}</p>
    <p className="mono-text-sm truncate">{txHash}</p>
  </div>

  <a href={polygonscanUrl} target="_blank"
     className="text-primary hover:underline flex-shrink-0">
    <ExternalLinkIcon className="w-4 h-4" />
  </a>
</div>
```

---

## 6. PAGE LAYOUTS

### 6.1 Marketplace Page

```
┌─────────────────────────────────────────────────┐
│  Page header: "Khám phá tài sản số"             │
│  Subtitle text                                  │
│  [Search bar full width]                        │
├──────────────┬──────────────────────────────────┤
│  FILTER      │  RESULTS                        │
│  SIDEBAR     │                                 │
│  200px       │  Sort bar + count               │
│              │                                 │
│  Categories  │  Grid 4 cols (desktop)          │
│  Price range │  → 3 cols (tablet)              │
│  Asset type  │  → 2 cols (mobile)              │
│  Rating      │  → 1 col  (small mobile)        │
│  Skills      │                                 │
│              │  Pagination                     │
└──────────────┴──────────────────────────────────┘
```

### 6.2 Project Detail Page

```
┌─────────────────────────────────────────────────┐
│  Breadcrumb: Dự án / Chi tiết dự án             │
├──────────────────────────┬──────────────────────┤
│  MAIN CONTENT (flex-1)   │  STICKY SIDEBAR      │
│                          │  (320px)             │
│  Category + ID           │                     │
│  Project Title (xl)      │  Price card:        │
│  Metadata row            │  Budget amount      │
│  Divider                 │  Deadline           │
│  Description             │  Experience level   │
│  Skills tags             │                     │
│  Divider                 │  [Smart Contract]   │
│  AI Matching section     │  [Lưu dự án]        │
│  → Freelancer list       │                     │
│  (Table style)           │  Seller info card   │
│                          │  Rating stats       │
└──────────────────────────┴──────────────────────┘
```

### 6.3 Dashboard Page

```
┌─────────────────────────────────────────────────┐
│  "Xin chào, {name}" + date                      │
├─────────────────────────────────────────────────┤
│  STATS ROW: 4 cards                             │
│  [Dự án active] [Tổng thu] [NFT sở hữu] [Rate]│
├─────────────────────────────────────────────────┤
│  LEFT (60%)              │  RIGHT (40%)         │
│  Recent Escrows          │  Quick actions       │
│  Recent Jobs             │  Notifications       │
│  Charts (fl_chart)       │  Wallet balance      │
└──────────────────────────┴──────────────────────┘
```

---

## 7. HOVER & INTERACTION STATES

```css
/* Tất cả interactive elements cần có hover state rõ ràng */

/* Cards */
.card-hover:hover {
  @apply shadow-card-hover border-primary/20;
  transform: translateY(-2px);
}

/* Nav items */
.nav-item:hover {
  @apply bg-surface-2 text-text-primary;
}

.nav-item.active {
  @apply bg-primary/10 text-primary font-semibold;
}

/* Table rows */
.table-row:hover {
  @apply bg-surface-2;
}

/* Buttons */
.btn-primary:hover { @apply opacity-90 shadow-lg; }
.btn-secondary:hover { @apply border-primary text-primary; }

/* Links */
a.link:hover { @apply underline; }

/* Focus states (accessibility) */
:focus-visible {
  @apply outline-2 outline-primary outline-offset-2;
}
```

---

## 8. TYPOGRAPHY USAGE (Web)

```tsx
// Page title
<h1 className="text-display text-text-primary">Khám phá tài sản số</h1>

// Section header
<h2 className="text-heading-lg text-text-primary">Dự án nổi bật</h2>

// Card title
<h3 className="text-heading-sm text-text-primary line-clamp-2">
  Thiết kế Website Thương mại điện tử
</h3>

// Body text
<p className="text-body-md text-text-secondary leading-relaxed">
  Mô tả dự án...
</p>

// Price
<span className="price-text text-price-xl">800 USDC</span>

// Metadata label
<span className="text-label-sm text-text-hint uppercase tracking-wider">
  Ngân sách
</span>

// Wallet address
<code className="mono-text">0x7a3...9f2b</code>

// Section "Xem tất cả"
<a href="/..." className="section-link">Xem tất cả →</a>
```

---

## 9. DARK MODE (Web — Optional future)

```typescript
// Chuẩn bị sẵn CSS variables cho dark mode
// Hiện tại: light mode only
// Sau này: toggle via next-themes

[data-theme="dark"] {
  --color-bg-light:       #0F172A;
  --color-surface:        #1E293B;
  --color-text-primary:   #F1F5F9;
  --color-text-secondary: #94A3B8;
  --color-border:         #334155;
  --color-divider:        #1E293B;
}
```

---

## 10. ANIMATION (Web)

```css
/* Page transitions (Framer Motion) */
.page-enter { opacity: 0; transform: translateY(8px); }
.page-enter-active { opacity: 1; transform: translateY(0); transition: all 250ms ease-out; }

/* Card hover */
.card-hover { transition: transform 200ms ease, box-shadow 200ms ease, border-color 200ms ease; }

/* Skeleton loading */
@keyframes shimmer {
  0%   { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}
.skeleton {
  background: linear-gradient(90deg, #E5E7EB 25%, #F9FAFB 50%, #E5E7EB 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}
```

---

## 11. shadcn/ui OVERRIDES

```tsx
// tailwind.config.ts — shadcn/ui mapping sang FDASmart colors

// Trong globals.css:
@layer base {
  :root {
    --background: 246 247 251;   /* bg-light */
    --foreground: 16 20 38;      /* text-primary */
    --card: 255 255 255;
    --card-foreground: 16 20 38;
    --primary: 59 91 255;        /* primary */
    --primary-foreground: 255 255 255;
    --secondary: 138 77 255;
    --muted: 246 247 251;
    --muted-foreground: 107 114 128;
    --border: 229 231 235;
    --ring: 59 91 255;
    --radius: 0.75rem;           /* 12px = md radius */
  }
}

// Component overrides:
// Button → btn-primary / btn-secondary class
// Card → card class
// Badge → badge-category / badge-verified class
// Input → input-field class
```

---

## 12. DO / DON'T (Web)

```
✅ DO:
  - Dùng Tailwind classes từ config đã định nghĩa
  - Dùng component classes: btn-primary, card, chip, badge-*
  - Price luôn dùng price-text class (primary color)
  - Hash/address luôn dùng mono-text class
  - Hover state cho mọi interactive element
  - Focus-visible cho accessibility
  - line-clamp-2 cho title text overflow
  - Responsive classes: sm: md: lg: xl:
  - Skeleton loading với .skeleton class
  - max-w-[1280px] mx-auto cho content container

❌ DON'T:
  - Hardcode màu hex trong JSX/TSX
  - Dùng style={{ }} cho màu/font (trừ dynamic values)
  - Quên responsive classes
  - Dùng px thay rem/Tailwind units
  - Tạo màu mới chưa có trong tailwind.config
  - Quên hover state cho cards/buttons
  - Dùng <img> thay next/image
  - Quên alt text cho images
  - Text overflow mà không có line-clamp hoặc truncate
```

---

## 13. SHARED WITH MOBILE

```
Những thứ WEB và MOBILE PHẢI giống nhau 100%:

Màu sắc:
  primary:   #3B5BFF
  secondary: #8A4DFF
  success:   #19C37D
  warning:   #FFB020
  error:     #EF4444

Terminology (text hiển thị):
  "Tiếp tục với Smart Contract"
  "NFT Ownership"
  "AI Matching"
  "Đã xác minh"
  "% phù hợp"
  "Xem trên Explorer"

Logic flow (giống hệt nhau):
  Upload → Hash → AI Check → IPFS → Smart Contract → NFT
  Job → AI Match → Escrow → Deliver → Confirm → Release

Những thứ KHÁC nhau (chấp nhận được):
  Layout: Web = sidebar+grid | Mobile = bottom nav+list
  Card size: Web rộng hơn
  Hover states: Web có | Mobile không có
  Sidebar/Topbar: Chỉ có Web
```
