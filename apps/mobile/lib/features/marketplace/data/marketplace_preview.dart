// vi-only-file: enums are translated (label getters); the rest is preview demo data.
import 'package:flutter/material.dart';

import '../../../core/utils/formatters.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/app_prefs.dart';

/// Asset types of asset-service (`PublicAsset.asset_type`).
enum AssetKind {
  sourceCode(
    'source_code',
    'Mã nguồn',
    'Mã nguồn',
    Icons.code_rounded,
    AppColors.primary,
  ),
  templateWeb(
    'template_web',
    'Template web',
    'Template',
    Icons.web_rounded,
    AppColors.sky,
  ),
  mobileApp(
    'mobile_app',
    'Ứng dụng di động',
    'Ứng dụng',
    Icons.smartphone_rounded,
    AppColors.aiAccent,
  ),
  workflow(
    'workflow',
    'Workflow',
    'Workflow',
    Icons.account_tree_rounded,
    AppColors.success,
  );

  const AssetKind(
    this.api,
    this._label,
    this._shortLabel,
    this.icon,
    this.accent,
  );
  final String api;
  final String _label;
  String get label => tr(_label, switch (this) {
    sourceCode => 'Source code',
    templateWeb => 'Web template',
    mobileApp => 'Mobile app',
    workflow => 'Workflow',
  });

  /// Chip and card label, as Home's category chips write it.
  final String _shortLabel;
  String get shortLabel => tr(_shortLabel, switch (this) {
    sourceCode => 'Source code',
    templateWeb => 'Template',
    mobileApp => 'App',
    workflow => 'Workflow',
  });
  final IconData icon;
  final Color accent;

  static AssetKind? fromApi(String? value) =>
      values.where((kind) => kind.api == value).firstOrNull;
}

/// `PublicAsset.license`.
enum AssetLicense {
  personal('Cá nhân'),
  commercial('Thương mại'),
  extended('Mở rộng');

  const AssetLicense(this._label);
  final String _label;
  String get label => tr(_label, switch (this) {
    personal => 'Personal',
    commercial => 'Commercial',
    extended => 'Extended',
  });
}

/// Sort keys of `GET /assets/search`.
enum MarketSort {
  relevance('Liên quan nhất'),
  newest('Mới nhất'),
  popular('Phổ biến'),
  priceAsc('Giá tăng dần'),
  priceDesc('Giá giảm dần');

  const MarketSort(this._label);
  final String _label;
  String get label => tr(_label, switch (this) {
    relevance => 'Most relevant',
    newest => 'Newest',
    popular => 'Popular',
    priceAsc => 'Price: low to high',
    priceDesc => 'Price: high to low',
  });
}

/// Price presets; the API takes `min_vnd` / `max_vnd`, a phone gets bands.
enum PriceBand {
  under500k('Dưới 500.000đ', 0, 500000),
  to1m('500.000đ – 1 triệu', 500000, 1000000),
  to2m('1 – 2 triệu', 1000000, 2000000),
  over2m('Trên 2 triệu', 2000000, null);

  const PriceBand(this._label, this.min, this.max);
  final String _label;
  String get label => tr(_label, switch (this) {
    under500k => 'Under 500,000đ',
    to1m => '500,000đ – 1 million',
    to2m => '1 – 2 million',
    over2m => 'Over 2 million',
  });
  final int min;
  final int? max;

  bool contains(int price) => price >= min && (max == null || price < max!);
}

/// A listed asset, shaped like `PublicAsset` so the API can replace the
/// sample list without touching the screen.
class MarketAsset {
  const MarketAsset({
    required this.id,
    required this.title,
    required this.kind,
    required this.license,
    required this.priceVnd,
    required this.tags,
    required this.seller,
    required this.listedAt,
    this.coverAsset,
    this.description,
    this.onchain = false,
    this.sales = 0,
    this.sellerId = '',
    this.imageUrls = const [],
    this.fileCount = 0,
    this.sizeBytes = 0,
    this.version = 1,
    this.files = const [],
    this.readme,
    this.languages = const {},
    this.licensePrices = const [],
  });

  final String id;
  final String title;
  final AssetKind kind;
  final AssetLicense license;
  final int priceVnd;
  final List<String> tags;
  final String seller;
  final DateTime listedAt;
  final String? coverAsset;
  final String? description;

  /// Registered on Avalanche (`onchain_asset_id` present).
  final bool onchain;

  /// Only ranks `MarketSort.popular`; the API does not expose a count.
  final int sales;

  final String sellerId;

  /// Approved preview images (ADR-035), large size, cover first.
  final List<String> imageUrls;
  final int fileCount, sizeBytes, version;

  /// The package's file tree (T8), README text and languages by bytes.
  final List<({String path, int size})> files;
  final String? readme;
  final Map<String, int> languages;

  /// VND price of each license tier on offer (ADR-050); empty on old listings.
  final List<int> licensePrices;

  /// `1.490.000đ`, or `Từ 1.490.000đ` when several tiers are on offer.
  String get priceLabel {
    if (licensePrices.isEmpty) return formatVnd(priceVnd);
    final lowest = licensePrices.reduce((a, b) => a < b ? a : b);
    return licensePrices.length > 1
        ? tr('Từ ${formatVnd(lowest)}', 'From ${formatVnd(lowest)}')
        : formatVnd(lowest);
  }
}

class MarketFilter {
  const MarketFilter({
    this.query = '',
    this.kind,
    this.band,
    this.sort = MarketSort.relevance,
  });

  final String query;
  final AssetKind? kind;
  final PriceBand? band;
  final MarketSort sort;

  /// Filters set in the sheet (type and search have their own controls).
  int get sheetCount => band == null ? 0 : 1;

  MarketFilter copyWith({
    String? query,
    AssetKind? Function()? kind,
    PriceBand? Function()? band,
    MarketSort? sort,
  }) => MarketFilter(
    query: query ?? this.query,
    kind: kind == null ? this.kind : kind(),
    band: band == null ? this.band : band(),
    sort: sort ?? this.sort,
  );

  /// A provider key: two filters asking the same are equal.
  @override
  bool operator ==(Object other) =>
      other is MarketFilter &&
      other.query == query &&
      other.kind == kind &&
      other.band == band &&
      other.sort == sort;

  @override
  int get hashCode => Object.hash(query, kind, band, sort);

  /// Same filter without the sheet's choices.
  MarketFilter clearSheet() =>
      MarketFilter(query: query, kind: kind, sort: sort);

  List<MarketAsset> apply(List<MarketAsset> assets) {
    final q = query.trim().toLowerCase();
    bool matches(MarketAsset a) =>
        q.isEmpty ||
        a.title.toLowerCase().contains(q) ||
        a.tags.any((tag) => tag.toLowerCase().contains(q));
    final hits = [
      for (final a in assets)
        if (matches(a) &&
            (kind == null || a.kind == kind) &&
            (band == null || band!.contains(a.priceVnd)))
          a,
    ];
    int titleFirst(MarketAsset a) =>
        q.isNotEmpty && a.title.toLowerCase().contains(q) ? 0 : 1;
    hits.sort(switch (sort) {
      MarketSort.relevance => (a, b) {
        final byTitle = titleFirst(a).compareTo(titleFirst(b));
        return byTitle != 0 ? byTitle : b.sales.compareTo(a.sales);
      },
      MarketSort.newest => (a, b) => b.listedAt.compareTo(a.listedAt),
      MarketSort.popular => (a, b) => b.sales.compareTo(a.sales),
      MarketSort.priceAsc => (a, b) => a.priceVnd.compareTo(b.priceVnd),
      MarketSort.priceDesc => (a, b) => b.priceVnd.compareTo(a.priceVnd),
    });
    return hits;
  }
}

/// Sample listings until the screen reads `GET /assets/search`.
abstract final class MarketplacePreview {
  static final assets = <MarketAsset>[
    MarketAsset(
      id: 'a1',
      title: 'Bộ mã nguồn website bán hàng (Laravel + Vue.js)',
      kind: AssetKind.sourceCode,
      license: AssetLicense.commercial,
      priceVnd: 1490000,
      tags: const ['Laravel', 'Vue.js', 'MySQL', 'E-commerce'],
      seller: 'DevStudio',
      listedAt: DateTime(2026, 11, 8),
      coverAsset: 'assets/images/marketplace/storefront.png',
      description:
          'Bộ mã nguồn website bán hàng hiện đại xây dựng với Laravel và Vue.js. '
          'Giao diện tối ưu SEO, dễ tuỳ chỉnh và phù hợp với các cửa hàng trực tuyến.',
      onchain: true,
      sales: 320,
    ),
    MarketAsset(
      id: 'a2',
      title: 'Dashboard Admin Template (React + Tailwind)',
      kind: AssetKind.templateWeb,
      license: AssetLicense.commercial,
      priceVnd: 890000,
      tags: const ['React', 'Tailwind', 'Dashboard'],
      seller: 'Pixel Hub',
      listedAt: DateTime(2026, 11, 7),
      coverAsset: 'assets/images/marketplace/dashboard.png',
      description:
          'Mẫu bảng quản trị xây dựng với React và Tailwind, dùng làm nền cho các trang quản lý và báo cáo.',
      onchain: true,
      sales: 186,
    ),
    MarketAsset(
      id: 'a3',
      title: 'Ứng dụng quản lý dự án (Flutter)',
      kind: AssetKind.mobileApp,
      license: AssetLicense.commercial,
      priceVnd: 1290000,
      tags: const ['Flutter', 'Firebase', 'Kanban'],
      seller: 'Minh Trần',
      listedAt: DateTime(2026, 11, 6),
      coverAsset: 'assets/images/marketplace/mobile.png',
      description:
          'Ứng dụng Flutter để theo dõi tiến độ và tổ chức công việc theo bảng Kanban, sử dụng Firebase.',
      onchain: true,
      sales: 52,
    ),
    MarketAsset(
      id: 'a4',
      title: 'Landing page SaaS (Next.js 14)',
      kind: AssetKind.templateWeb,
      license: AssetLicense.personal,
      priceVnd: 450000,
      tags: const ['Next.js', 'Landing', 'SEO'],
      seller: 'Linh Đào',
      listedAt: DateTime(2026, 11, 1),
      coverAsset: 'assets/images/home/landing.png',
      description:
          'Mẫu trang giới thiệu sản phẩm SaaS bằng Next.js 14, có thể tuỳ chỉnh nội dung và thông tin SEO.',
      sales: 74,
    ),
    MarketAsset(
      id: 'a5',
      title: 'Workflow n8n chăm sóc khách hàng qua Zalo OA',
      kind: AssetKind.workflow,
      license: AssetLicense.commercial,
      priceVnd: 690000,
      tags: const ['n8n', 'Zalo', 'CRM'],
      seller: 'AutoFlow',
      listedAt: DateTime(2026, 11, 5),
      coverAsset: 'assets/images/marketplace/workflow.png',
      description:
          'Workflow n8n cho quy trình chăm sóc khách hàng qua Zalo OA và quản lý thông tin liên hệ.',
      onchain: true,
      sales: 98,
    ),
    MarketAsset(
      id: 'a6',
      title: 'API thanh toán VietQR mẫu (Go + Fiber)',
      kind: AssetKind.sourceCode,
      license: AssetLicense.extended,
      priceVnd: 2400000,
      tags: const ['Go', 'Fiber', 'VietQR', 'PostgreSQL'],
      seller: 'DevStudio',
      listedAt: DateTime(2026, 10, 9),
      onchain: true,
      sales: 41,
    ),
    MarketAsset(
      id: 'a7',
      title: 'App đặt lịch spa (React Native)',
      kind: AssetKind.mobileApp,
      license: AssetLicense.commercial,
      priceVnd: 1850000,
      tags: const ['React Native', 'Booking'],
      seller: 'Hana Apps',
      listedAt: DateTime(2026, 8, 30),
      sales: 23,
    ),
    MarketAsset(
      id: 'a8',
      title: 'UI kit thương mại điện tử (Figma + HTML)',
      kind: AssetKind.templateWeb,
      license: AssetLicense.personal,
      priceVnd: 320000,
      tags: const ['Figma', 'HTML', 'UI kit'],
      seller: 'Pixel Hub',
      listedAt: DateTime(2026, 11, 4),
      sales: 140,
    ),
    MarketAsset(
      id: 'a9',
      title: 'Workflow tự động đăng bài Facebook và TikTok (Make)',
      kind: AssetKind.workflow,
      license: AssetLicense.personal,
      priceVnd: 390000,
      tags: const ['Make', 'Facebook', 'TikTok'],
      seller: 'AutoFlow',
      listedAt: DateTime(2026, 9, 12),
      sales: 65,
    ),
    MarketAsset(
      id: 'a10',
      title: 'Hệ thống quản lý kho (Django)',
      kind: AssetKind.sourceCode,
      license: AssetLicense.commercial,
      priceVnd: 3200000,
      tags: const ['Django', 'Python', 'Inventory'],
      seller: 'Nam Lê',
      listedAt: DateTime(2026, 7, 15),
      onchain: true,
      sales: 17,
    ),
  ];
}
