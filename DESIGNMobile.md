# DESIGN.md — FDASmart Mobile App (Flutter)

> File này là **nguồn sự thật duy nhất** về UI/UX cho app Flutter.
> Claude PHẢI đọc file này trước khi viết bất kỳ Widget nào.
> Mọi màu, font, spacing, radius phải lấy từ đây — KHÔNG tự ý thêm.

---

## 1. BRAND IDENTITY

```
Tên app:     FDASmart
Tagline:     Freelance Digital Assets Smart & Secure
Lĩnh vực:   Web3 · AI · Smart Contract · NFT
Cảm giác:   Hiện đại · Tin cậy · Công nghệ cao · Tối giản
Market:      Châu Á — tiếng Việt + thuật ngữ Web3 tiếng Anh
```

---

## 2. COLOR SYSTEM

### Primary Palette

```dart
// lib/core/config/theme/app_colors.dart

class AppColors {
  // ── Primary ────────────────────────────────────────
  static const primary        = Color(0xFF3B5BFF); // Electric blue
  static const secondary      = Color(0xFF8A4DFF); // Violet

  // ── Gradient ───────────────────────────────────────
  // Dùng cho button chính, hero card, banner
  static const gradientStart  = Color(0xFF3B5BFF);
  static const gradientEnd    = Color(0xFF8A4DFF);

  // Gradient dark (onboarding, NFT banner, hero card)
  static const gradientDarkStart = Color(0xFF1A1F5E); // Deep navy blue
  static const gradientDarkEnd   = Color(0xFF2D1B69); // Deep violet

  // ── Background ─────────────────────────────────────
  static const backgroundDark   = Color(0xFF070B2D); // Dark navy — onboarding
  static const backgroundLight  = Color(0xFFF6F7FB); // Soft surface — main app
  static const surface          = Color(0xFFFFFFFF); // Card, sheet
  static const surfaceSecondary = Color(0xFFF6F7FB); // Chip, input background

  // ── Semantic ───────────────────────────────────────
  static const success   = Color(0xFF19C37D); // Success green
  static const warning   = Color(0xFFFFB020); // Warning orange
  static const error     = Color(0xFFEF4444); // Error red
  static const info      = Color(0xFF3B5BFF); // Info = primary

  // ── Text ───────────────────────────────────────────
  static const textPrimary   = Color(0xFF101426);
  static const textSecondary = Color(0xFF6B7280);
  static const textHint      = Color(0xFFB0B7C3);
  static const textOnDark    = Color(0xFFFFFFFF);
  static const textOnDarkSub = Color(0xFFB8C0E0);

  // ── Border / Divider ───────────────────────────────
  static const border        = Color(0xFFE5E7EB);
  static const borderFocus   = Color(0xFF3B5BFF);
  static const divider       = Color(0xFFF0F1F5);

  // ── Matching Score Colors ──────────────────────────
  static const matchHigh   = Color(0xFF19C37D); // >= 95%
  static const matchMid    = Color(0xFF3B5BFF); // 80-94%
  static const matchLow    = Color(0xFFFFB020); // < 80%

  // ── Blockchain Status ──────────────────────────────
  static const txPending   = Color(0xFFFFB020);
  static const txConfirmed = Color(0xFF19C37D);
  static const txFailed    = Color(0xFFEF4444);

  // ── Verified Badge ─────────────────────────────────
  static const verified    = Color(0xFF19C37D);
  static const verifiedBg  = Color(0xFFECFDF5);

  // ── Overlay ────────────────────────────────────────
  static const overlay     = Color(0x66000000); // 40% black

  // ── Skeleton loading ───────────────────────────────
  static const shimmerBase     = Color(0xFFE5E7EB);
  static const shimmerHighlight= Color(0xFFF9FAFB);
}
```

### Gradient Definitions

```dart
class AppGradients {
  // Button gradient — dùng cho mọi primary button
  static const primary = LinearGradient(
    colors: [Color(0xFF3B5BFF), Color(0xFF8A4DFF)],
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
  );

  // Hero card dark gradient (Home screen)
  static const heroDark = LinearGradient(
    colors: [Color(0xFF1A1F5E), Color(0xFF2D1B69)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  // Onboarding dark background
  static const onboarding = LinearGradient(
    colors: [Color(0xFF070B2D), Color(0xFF1A0A3D)],
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
  );

  // NFT banner gradient (Screen 4)
  static const nftBanner = LinearGradient(
    colors: [Color(0xFF1A1F5E), Color(0xFF3B2080)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  // Card accent gradient
  static const cardAccent = LinearGradient(
    colors: [Color(0xFF3B5BFF), Color(0xFF8A4DFF)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
}
```

### Color Usage Rules

```
✅ Primary button       → gradient primary (blue→violet)
✅ Active nav tab       → primary #3B5BFF
✅ Link text            → primary #3B5BFF
✅ Blockchain info      → primary #3B5BFF (Token ID, Avalanche)
✅ Budget/Price (USDC)  → primary #3B5BFF font weight 700
✅ Match score          → matchHigh / matchMid / matchLow
✅ Verified badge       → success #19C37D
✅ Onboarding bg        → gradient onboarding
✅ Hero card bg         → gradient heroDark
✅ NFT banner bg        → gradient nftBanner
✅ Secondary button     → surface white, border border, text primary
❌ KHÔNG tự thêm màu ngoài danh sách trên
```

---

## 3. TYPOGRAPHY

```dart
// lib/core/config/theme/app_typography.dart

class AppTypography {
  // Font: Inter hoặc SF Pro (system font fallback)
  // pubspec.yaml: google_fonts: ^6.x → GoogleFonts.inter()

  // ── Display ──────────────────────────────────────────
  // Logo, onboarding title
  static const displayLarge = TextStyle(
    fontSize: 32,
    fontWeight: FontWeight.w800,
    letterSpacing: -0.5,
    color: AppColors.textPrimary,
  );

  // ── Heading ──────────────────────────────────────────
  // Screen title, project title
  static const headingXL = TextStyle(
    fontSize: 24,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.3,
    color: AppColors.textPrimary,
  );

  static const headingLG = TextStyle(
    fontSize: 20,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.2,
    color: AppColors.textPrimary,
  );

  static const headingMD = TextStyle(
    fontSize: 17,
    fontWeight: FontWeight.w700,
    color: AppColors.textPrimary,
  );

  static const headingSM = TextStyle(
    fontSize: 15,
    fontWeight: FontWeight.w600,
    color: AppColors.textPrimary,
  );

  // ── Body ─────────────────────────────────────────────
  static const bodyLG = TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w400,
    height: 1.6,
    color: AppColors.textPrimary,
  );

  static const bodyMD = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w400,
    height: 1.5,
    color: AppColors.textSecondary,
  );

  static const bodySM = TextStyle(
    fontSize: 12,
    fontWeight: FontWeight.w400,
    height: 1.4,
    color: AppColors.textSecondary,
  );

  // ── Label ─────────────────────────────────────────────
  // Badge, chip, metadata
  static const labelLG = TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w600,
    color: AppColors.textPrimary,
  );

  static const labelMD = TextStyle(
    fontSize: 12,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.1,
    color: AppColors.textSecondary,
  );

  static const labelSM = TextStyle(
    fontSize: 11,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.2,
    color: AppColors.textSecondary,
  );

  // ── Price / Amount ────────────────────────────────────
  // USDC, AVAX amounts
  static const price = TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w700,
    color: AppColors.primary,
    letterSpacing: -0.2,
  );

  static const priceSmall = TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w700,
    color: AppColors.primary,
  );

  // ── Monospace ─────────────────────────────────────────
  // Wallet address, hash, token ID
  static const mono = TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w400,
    fontFamily: 'Courier',
    color: AppColors.textSecondary,
    letterSpacing: 0.3,
  );

  static const monoSM = TextStyle(
    fontSize: 11,
    fontWeight: FontWeight.w400,
    fontFamily: 'Courier',
    color: AppColors.textSecondary,
  );
}
```

### Typography Usage Rules

```
displayLarge  → Logo "FDASmart" trên onboarding, chỉ màn onboarding
headingXL     → Project title ("Thiết kế Website...")
headingLG     → Screen title trong AppBar
headingMD     → Section header ("Dự án nổi bật", "AI Matching")
headingSM     → Card title nhỏ, freelancer name
bodyLG        → Mô tả dự án, body text quan trọng
bodyMD        → Mô tả phụ, metadata text
bodySM        → Note, caption nhỏ
labelLG       → Button text, tab label active
labelMD       → Badge text, chip text, tab label inactive
price         → Số tiền USDC/AVAX (luôn màu primary #3B5BFF)
mono          → Token ID, wallet address, tx hash
```

---

## 4. SPACING SYSTEM

```dart
class AppSpacing {
  // Base unit: 4px
  static const double xs  = 4;
  static const double sm  = 8;
  static const double md  = 12;
  static const double lg  = 16;
  static const double xl  = 20;
  static const double xxl = 24;
  static const double x3l = 32;
  static const double x4l = 40;
  static const double x5l = 48;

  // Screen horizontal padding
  static const double screenH = 20;

  // Card internal padding
  static const EdgeInsets cardPadding =
      EdgeInsets.symmetric(horizontal: 16, vertical: 14);

  // Section spacing (khoảng cách giữa các sections)
  static const double sectionGap = 24;

  // Item spacing trong list
  static const double itemGap = 12;
}
```

---

## 5. BORDER RADIUS SYSTEM

```dart
class AppRadius {
  // Component radius
  static const double xs  = 6;   // Badge nhỏ, chip nhỏ
  static const double sm  = 8;   // Input field, tag
  static const double md  = 12;  // Card nhỏ, bottom sheet header
  static const double lg  = 16;  // Card chính, hero card
  static const double xl  = 20;  // Modal bottom sheet
  static const double xxl = 24;  // Large card, banner
  static const double pill= 100; // Button pill, badge pill

  // Shortcuts
  static BorderRadius cardSM  = BorderRadius.circular(12);
  static BorderRadius cardMD  = BorderRadius.circular(16);
  static BorderRadius cardLG  = BorderRadius.circular(20);
  static BorderRadius button  = BorderRadius.circular(100); // Pill
  static BorderRadius chip    = BorderRadius.circular(100); // Pill
  static BorderRadius badge   = BorderRadius.circular(100); // Pill
  static BorderRadius input   = BorderRadius.circular(10);
  static BorderRadius avatar  = BorderRadius.circular(100); // Circle
}
```

---

## 6. SHADOW SYSTEM

```dart
class AppShadows {
  // Card shadow — mềm, không nặng
  static final card = [
    BoxShadow(
      color: const Color(0xFF101426).withOpacity(0.06),
      blurRadius: 12,
      offset: const Offset(0, 4),
    ),
  ];

  // Elevated card (hover state)
  static final cardElevated = [
    BoxShadow(
      color: const Color(0xFF3B5BFF).withOpacity(0.12),
      blurRadius: 20,
      offset: const Offset(0, 6),
    ),
  ];

  // Button shadow
  static final button = [
    BoxShadow(
      color: const Color(0xFF3B5BFF).withOpacity(0.30),
      blurRadius: 16,
      offset: const Offset(0, 6),
    ),
  ];

  // NFT glow (Screen 4)
  static final nftGlow = [
    BoxShadow(
      color: const Color(0xFF8A4DFF).withOpacity(0.50),
      blurRadius: 30,
      spreadRadius: 5,
    ),
  ];
}
```

---

## 7. COMPONENT SPECIFICATIONS

### 7.1 Buttons

```dart
// PRIMARY BUTTON — gradient pill
// Dùng cho: "Bắt đầu ngay", "Tiếp tục với Smart Contract", "Khám phá ngay"
Container(
  height: 52,
  decoration: BoxDecoration(
    gradient: AppGradients.primary,
    borderRadius: AppRadius.button,
    boxShadow: AppShadows.button,
  ),
  child: Center(
    child: Text('Bắt đầu ngay',
      style: AppTypography.labelLG.copyWith(
        color: Colors.white,
        fontSize: 16,
        fontWeight: FontWeight.w700,
      ),
    ),
  ),
)

// SECONDARY BUTTON — outlined
// Dùng cho: "Lưu dự án", "Đăng nhập", "Xem trên Explorer"
Container(
  height: 52,
  decoration: BoxDecoration(
    color: Colors.white,
    borderRadius: AppRadius.button,
    border: Border.all(color: AppColors.border, width: 1.5),
  ),
  child: Center(
    child: Text('Lưu dự án',
      style: AppTypography.labelLG.copyWith(
        color: AppColors.textPrimary,
        fontSize: 16,
      ),
    ),
  ),
)

// TEXT LINK BUTTON — "Đăng nhập", "Xem tất cả"
TextButton(
  child: Text('Xem tất cả >',
    style: AppTypography.labelMD.copyWith(color: AppColors.primary),
  ),
)
```

### 7.2 Cards

```dart
// STANDARD CARD — white, shadow
Container(
  decoration: BoxDecoration(
    color: AppColors.surface,
    borderRadius: AppRadius.cardMD,   // 16px
    boxShadow: AppShadows.card,
    border: Border.all(color: AppColors.border.withOpacity(0.5)),
  ),
  padding: AppSpacing.cardPadding,
)

// DARK GRADIENT CARD — hero, banner
Container(
  decoration: BoxDecoration(
    gradient: AppGradients.heroDark,
    borderRadius: AppRadius.cardLG,   // 20px
  ),
  padding: const EdgeInsets.all(20),
)

// PROJECT CARD (Home screen featured)
// Width: ~160px (horizontal scroll)
// Height: ~220px
// Structure: image(140px) + padding(12px) + title + price + ai_count
```

### 7.3 Chips / Skill Tags

```dart
// SKILL CHIP — "Figma", "UI/UX Design"
Container(
  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
  decoration: BoxDecoration(
    color: AppColors.surfaceSecondary,
    borderRadius: AppRadius.chip,
    border: Border.all(color: AppColors.border),
  ),
  child: Text('Figma', style: AppTypography.labelMD),
)

// CATEGORY BADGE — "Thiết kế" (màu primary nhạt)
Container(
  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
  decoration: BoxDecoration(
    color: AppColors.primary.withOpacity(0.10),
    borderRadius: AppRadius.badge,
  ),
  child: Text('Thiết kế',
    style: AppTypography.labelMD.copyWith(color: AppColors.primary),
  ),
)

// VERIFIED BADGE — "Đã xác minh"
Container(
  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
  decoration: BoxDecoration(
    color: AppColors.verifiedBg,
    borderRadius: AppRadius.badge,
  ),
  child: Row(children: [
    Icon(Icons.verified, size: 12, color: AppColors.verified),
    SizedBox(width: 4),
    Text('Đã xác minh',
      style: AppTypography.labelSM.copyWith(color: AppColors.verified),
    ),
  ]),
)

// MATCH SCORE CHIP — "98% phù hợp"
// Màu theo score: >=95 → matchHigh, 80-94 → matchMid, <80 → matchLow
Container(
  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
  decoration: BoxDecoration(
    color: scoreColor.withOpacity(0.12),
    borderRadius: AppRadius.badge,
  ),
  child: Text('98% phù hợp',
    style: AppTypography.labelSM.copyWith(color: scoreColor),
  ),
)
```

### 7.4 Feature Shortcut Grid (Home Screen)

```
Layout: Row, 5 items, spacing đều
Item structure:
  - Icon container: 48x48, background surfaceSecondary, radius 12
  - Icon: 24x24, color primary
  - Label: bodySM, textSecondary, textAlign center, maxLines 2

5 shortcuts:
  AI Matching        → Icons.psychology_outlined
  Escrow Smart       → Icons.lock_outline
  NFT Ownership      → Icons.token_outlined
  Dispute Resolution → Icons.balance_outlined
  Portfolio on-chain → Icons.account_balance_wallet_outlined
```

### 7.5 Freelancer List Item (AI Matching)

```
Structure (Screen 3):
Row [
  Rank number (24px, bold, textSecondary)
  Avatar (40px circle, cached image, initials fallback)
  Column [
    Name (headingSM)
    Row [ MatchChip, Star icon, rating text ]
  ]
  Spacer
  Column [
    Price text (price style)
    Chevron icon (textHint)
  ]
]

Divider: height 1, color border, indent 56 (bỏ qua rank+avatar)
```

### 7.6 NFT Info Table (Screen 4)

```
Structure:
Card (white, shadow, radius 16) [
  Rows của InfoRow widget:
    label: (bodySM, textSecondary)
    value: (labelLG, textPrimary)
    Đặc biệt:
      - Token ID: value dùng TextStyle mono + copy icon
      - Blockchain: Row[ AvalancheIcon(16px), Text(primary color) ]
      - Chuỗi khối: mono + copy icon
      - Chủ sở hữu: Row[ Avatar(28px), Name, VerifiedBadge ]
]
Divider giữa các row: color border, height 1
```

### 7.7 Timeline (Lịch sử chuyển nhượng)

```
Structure:
Column [
  TimelineItem (3 items):
    Row [
      Column [
        CircleAvatar(20px, gradient primary, icon check)
        nếu !isLast: VerticalLine(height 40, color border)
      ]
      SizedBox(width: 12)
      Expanded [
        Row [
          Text(event name, labelLG)
          Spacer
          Text(datetime, bodySM, textSecondary)
        ]
        Text(actor, bodySM, textSecondary)
      ]
    ]
]
```

### 7.8 AppBar

```dart
// Standard AppBar
AppBar(
  backgroundColor: AppColors.surface,
  elevation: 0,
  leading: IconButton(
    icon: Icon(Icons.arrow_back_ios_new, size: 20, color: AppColors.textPrimary),
  ),
  title: Text(title, style: AppTypography.headingLG),
  centerTitle: true,
  actions: [IconButton(icon: Icon(...))],
  bottom: PreferredSize(
    preferredSize: Size.fromHeight(1),
    child: Divider(height: 1, color: AppColors.divider),
  ),
)

// Home AppBar — không có back, có logo
AppBar(
  backgroundColor: AppColors.surface,
  leading: IconButton(icon: Icon(Icons.menu)),
  title: Row([
    FDASmartLogo(height: 28),
    Text('FDASmart', style: headingMD.copyWith(color: primary))
  ]),
  centerTitle: true,
  actions: [NotificationBell(hasDot: true)],
)
```

### 7.9 Bottom Navigation Bar

```dart
// 5 tabs: Trang chủ | Dự án | [FAB +] | Tin nhắn | Ví
// Active: color primary, icon + label
// Inactive: color textHint

// FAB center button:
FloatingActionButton(
  backgroundColor: Colors.transparent,
  elevation: 0,
  child: Container(
    width: 56, height: 56,
    decoration: BoxDecoration(
      gradient: AppGradients.primary,
      shape: BoxShape.circle,
      boxShadow: AppShadows.button,
    ),
    child: Icon(Icons.add, color: Colors.white, size: 28),
  ),
)

BottomNavigationBar(
  selectedItemColor: AppColors.primary,
  unselectedItemColor: AppColors.textHint,
  selectedLabelStyle: AppTypography.labelSM.copyWith(color: AppColors.primary),
  unselectedLabelStyle: AppTypography.labelSM,
  backgroundColor: AppColors.surface,
  elevation: 8,
  type: BottomNavigationBarType.fixed,
)
```

### 7.10 Rating Stars

```dart
// Star icon: Icons.star_rounded
// Active color: Color(0xFFFFB020)  ← warning orange = gold star
// Size: 14px (small), 16px (medium)
// Pattern: Row[ Icon, SizedBox(2), Text(rating, labelMD) ]
```

---

## 8. SCREEN-SPECIFIC SPECS

### Screen 1 — Onboarding

```
Background: gradient onboarding (dark navy)
Status bar: light (white icons)
All text: white

Logo area (top 30%):
  - FDASmart logo icon: 80x80px, gradient primary, 3D-style, centered
  - "FDASmart" text: displayLarge, white, center
  - Tagline: bodyLG, textOnDarkSub, center, padding horizontal 32

Illustration (middle 35%):
  - NFT card 3D glowing on pedestal
  - Surrounding: shield icon, </> code icon, blockchain cube
  - All illustration elements use primary/secondary colors with glow

Subtitle text (below illustration):
  fontSize: 14, color: textOnDarkSub, textAlign: center, padding: 24h

Dots pagination: 3 dots, active = white 8px, inactive = white 30% opacity 6px

Bottom area:
  - Primary button: gradient, full width, height 52, margin bottom 16
  - "Đăng nhập" text link: white, center, opacity 0.8
```

### Screen 2 — Home Dashboard

```
Background: backgroundLight (#F6F7FB)
Status bar: dark (dark icons)

AppBar: white surface, hamburger | logo | notification

Hero Card:
  - Gradient heroDark, radius 20, margin horizontal 20, height ~140
  - 3 text lines (white, bold)
  - "Khám phá ngay" button: gradient primary, radius 8, height 36
  - Right side: illustration AI/blockchain (small, ~80x80)

Feature Grid:
  - Background: white
  - Padding: 16px all
  - 5 items evenly spaced
  - Item: icon(48x48 surface, radius 12) + label(bodySM, 2lines, center)

Section "Dự án nổi bật":
  - Header Row: headingMD + "Xem tất cả >" link
  - Horizontal scroll, item width 160, gap 12
  - Project card: white, shadow, radius 16
    - Image: 120px height, radius 12 top, object-fit cover
    - Title: headingSM, 2 lines
    - Price: price style (primary, bold)
    - "AI gợi ý X freelancer": bodySM, textSecondary

Section "Freelancer nổi bật":
  - Header Row: headingMD + "Xem tất cả >"
  - Horizontal scroll
  - Avatar 56px + name(labelMD) + rating(star + score)
```

### Screen 3 — Project Detail

```
Background: backgroundLight
AppBar: white, back | "Chi tiết dự án" | share icon

Content (scrollable):
  Padding: horizontal 20

  Row [ CategoryBadge | Spacer | "ID: PRJ-240521" (monoSM) ]
  SizedBox(height: 12)

  Project title: headingXL, 2-3 lines
  Bookmark icon: top right of title area

  SizedBox(height: 16)

  Metadata Row (3 columns):
    Col [ label(bodySM, textSecondary) | value(headingSM) ]
    "Ngân sách" → value: price style (primary, 700)
    "Hạn chót"  → value: headingSM (textPrimary)
    "Cấp độ"    → value: headingSM (textPrimary)
    Dividers dọc giữa columns: color border

  SizedBox(height: 20)

  Section "Mô tả dự án":
    headingMD + SizedBox(8) + bodyMD (textSecondary)

  SizedBox(height: 16)

  Section "Kỹ năng yêu cầu":
    headingMD + SizedBox(10) + Wrap(spacing: 8, runSpacing: 8) + SkillChips

  SizedBox(height: 20)

  Section "AI Matching – Top freelancer phù hợp":
    Row [ headingMD | Spacer | "Xem tất cả >" ]
    SizedBox(8)
    List 3 FreelancerMatchItem (divider between items)

  SizedBox(height: 24)

Bottom sticky area:
  Container(white, shadow top, padding 16+safeArea) [
    PrimaryButton("Tiếp tục với Smart Contract")
    SizedBox(12)
    SecondaryButton("Lưu dự án")
  ]
```

### Screen 4 — NFT Ownership

```
Background: backgroundLight
AppBar: white, back | "NFT Ownership" | help icon

NFT Banner:
  Container(
    gradient: nftBanner,
    height: 180,
    radius: 0 (full width),
    child: Center(
      NFT Hexagon: gradient primary/secondary, glow effect
      Size: ~100x100px
    )
  )

Content padding: horizontal 20

SizedBox(16)

Info Card (white, shadow, radius 16):
  Padding 16
  InfoRows với dividers:
    Tên tài sản    | bodyMD → value: labelLG
    Token ID       | bodyMD → value: mono + CopyIcon(16, primary)
    Blockchain     | bodyMD → value: Row[AvalancheIcon, Text(primary)]
    Chuỗi khối     | bodyMD → value: mono + CopyIcon
    Ngày mint      | bodyMD → value: labelLG
    Chủ sở hữu     | bodyMD → value: Row[Avatar(28), Name, VerifiedBadge]

SizedBox(16)

Timeline Card (white, shadow, radius 16):
  Padding 16
  Header: headingMD "Lịch sử chuyển nhượng"
  SizedBox(12)
  3 TimelineItems

SizedBox(24)

Bottom:
  OutlinedButton "Xem trên Explorer" với ExternalLink icon
  Màu: outline primary, text primary
```

---

## 9. ICONS

```dart
// Package: flutter_phosphor_icons HOẶC dùng Icons (Material)
// Style: Line / Outlined — KHÔNG dùng filled (trừ active state)
// Size chuẩn: 24px (nav, appbar), 20px (inline), 16px (badge), 14px (small)

// Mapping icons theo chức năng:
const iconMap = {
  'home'        : Icons.home_outlined,       // active: Icons.home
  'project'     : Icons.article_outlined,    // active: Icons.article
  'message'     : Icons.chat_bubble_outline, // active: Icons.chat_bubble
  'wallet'      : Icons.account_balance_wallet_outlined,
  'back'        : Icons.arrow_back_ios_new,
  'menu'        : Icons.menu,
  'notification': Icons.notifications_outlined,
  'search'      : Icons.search,
  'share'       : Icons.ios_share,
  'bookmark'    : Icons.bookmark_border,
  'bookmark_on' : Icons.bookmark,
  'help'        : Icons.help_outline,
  'copy'        : Icons.copy_outlined,
  'external'    : Icons.open_in_new,
  'verified'    : Icons.verified,
  'star'        : Icons.star_rounded,
  'chevron'     : Icons.chevron_right,
  'plus'        : Icons.add,
  'check'       : Icons.check,
  'nft'         : Icons.token_outlined,
  'ai'          : Icons.psychology_outlined,
  'escrow'      : Icons.lock_outline,
  'dispute'     : Icons.balance_outlined,
  'portfolio'   : Icons.account_balance_wallet_outlined,
  'avalanche'     : // Custom SVG asset
}
```

---

## 10. ANIMATION GUIDELINES

```dart
// Duration standards
const Duration fast    = Duration(milliseconds: 150); // Micro interactions
const Duration normal  = Duration(milliseconds: 250); // Standard transitions
const Duration slow    = Duration(milliseconds: 400); // Page transitions

// Curves
const Curve easeIn    = Curves.easeIn;
const Curve easeOut   = Curves.easeOut;
const Curve easeInOut = Curves.easeInOut;
const Curve spring    = Curves.elasticOut; // Bounce effects

// Page transition: slide from right (GoRouter default)
// Bottom sheet: slide from bottom với fade
// Loading: shimmer effect (shimmer package)
// Skeleton: pulse animation, colors shimmerBase → shimmerHighlight
```

---

## 11. RESPONSIVE BREAKPOINTS

```dart
// Mobile-only app — nhưng support sizes:
// Small phone: 360px width (Samsung A-series)
// Standard:    390px width (iPhone 14)
// Large phone: 430px width (iPhone 14 Plus)
// Tablet:      768px+ (future)

// Horizontal padding: screenH = 20px (tất cả sizes)
// Min tap target: 44x44px (iOS HIG)
// Font không scale theo system (textScaleFactor capped at 1.2)
```

---

## 12. ASSET NAMING CONVENTION

```
lib/
├── assets/
│   ├── images/
│   │   ├── onboarding_illustration.png   ← NFT 3D pedestal
│   │   ├── ai_chip_illustration.png      ← Home hero card
│   │   └── nft_hexagon.png               ← Screen 4 banner
│   ├── icons/
│   │   ├── avalanche_logo.svg
│   │   ├── fdasmart_logo.svg
│   │   └── ...
│   └── animations/
│       ├── loading_blockchain.json       ← Lottie
│       └── tx_success.json               ← Lottie

// Naming: snake_case, mô tả nội dung, không dùng số
// SVG cho icons, PNG/WebP cho illustrations
// Lottie JSON cho animations
```

---

## 13. DO / DON'T CHECKLIST

```
✅ DO:
  - Dùng đúng màu từ AppColors (không hardcode hex)
  - Dùng đúng TextStyle từ AppTypography
  - Dùng gradient cho primary button và dark cards
  - Hiển thị TransactionStatusWidget cho mọi blockchain action
  - Dùng skeleton loader thay blank space khi loading
  - Dùng pill radius (100px) cho button và badge
  - Dùng card radius 16px cho standard cards
  - Price/Amount luôn màu primary, font weight 700
  - Wallet address, hash, token ID luôn dùng mono font
  - Verified badge luôn màu success green

❌ DON'T:
  - Hardcode Color(0xFF...) trong widget — dùng AppColors
  - Hardcode TextStyle trong widget — dùng AppTypography
  - Dùng elevation cao (> 2) cho cards
  - Dùng màu đỏ cho giá tiền (chỉ dùng cho error)
  - Mix icon styles (filled + outlined cùng screen)
  - Dùng font size ngoài scale đã định
  - Thêm màu mới chưa có trong AppColors
  - Bỏ qua safe area (MediaQuery.of(context).padding)
  - Dùng Navigator trực tiếp — phải dùng GoRouter
```

---

## 14. THEME SETUP (main.dart)

```dart
MaterialApp.router(
  theme: ThemeData(
    useMaterial3: true,
    fontFamily: GoogleFonts.inter().fontFamily,
    colorScheme: ColorScheme.light(
      primary: AppColors.primary,
      secondary: AppColors.secondary,
      surface: AppColors.surface,
      background: AppColors.backgroundLight,
      error: AppColors.error,
    ),
    scaffoldBackgroundColor: AppColors.backgroundLight,
    cardColor: AppColors.surface,
    dividerColor: AppColors.divider,
    appBarTheme: AppBarTheme(
      backgroundColor: AppColors.surface,
      foregroundColor: AppColors.textPrimary,
      elevation: 0,
      centerTitle: true,
      titleTextStyle: AppTypography.headingLG,
    ),
    bottomNavigationBarTheme: BottomNavigationBarThemeData(
      backgroundColor: AppColors.surface,
      selectedItemColor: AppColors.primary,
      unselectedItemColor: AppColors.textHint,
      elevation: 8,
      type: BottomNavigationBarType.fixed,
    ),
  ),
)
```
