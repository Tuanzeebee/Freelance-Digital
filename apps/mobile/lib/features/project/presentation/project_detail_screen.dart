import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import 'widgets/product_media.dart';
import '../../../core/config/app_prefs.dart';

const _ink = AppColors.gradientDarkStart;

class ProjectDetailScreen extends StatefulWidget {
  const ProjectDetailScreen({super.key, this.asset, this.inbox, this.previews});

  final MarketAsset? asset;
  final InboxPreview? inbox;

  /// The published watermarked pages (the router passes `AssetPreviewPages`);
  /// it hides itself when there is none.
  final Widget? previews;

  @override
  State<ProjectDetailScreen> createState() => _ProjectDetailScreenState();
}

class _ProjectDetailScreenState extends State<ProjectDetailScreen> {
  static const _referenceAssetId = 'a1';

  MarketAsset get _asset =>
      widget.asset ??
      MarketplacePreview.assets.firstWhere(
        (asset) => asset.id == _referenceAssetId,
      );
  bool get _isReference => _asset.id == _referenceAssetId;

  bool _expanded = false;

  Future<void> _openChat() async {
    if (_isReference) {
      context.push(RouteNames.chatThreadPath('devstudio'));
      return;
    }
    final asset = _asset;
    final inbox = widget.inbox!;
    if (inbox.remote) {
      // The server opens (or reuses) the chat with the seller, as on the web.
      try {
        final id = await inbox.openWith(peerId: asset.sellerId);
        if (id != null && mounted) {
          await context.push(RouteNames.chatThreadPath(id));
        }
      } on Object catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context)
            ..hideCurrentSnackBar()
            ..showSnackBar(SnackBar(content: Text(errorText(e))));
        }
      }
      return;
    }
    final thread = inbox.openConversation(
      id: 'listing-${asset.id}',
      name: asset.seller,
      subject: asset.title,
    );
    context.push(RouteNames.chatThreadPath(thread.id));
  }

  Future<void> _share() async {
    await Clipboard.setData(ClipboardData(text: _asset.title));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(tr('Đã sao chép tên sản phẩm.', 'Product name copied.')),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final asset = _asset;
    final reference = _isReference;
    final store = storeBuildOf(context);
    final title = reference
        ? 'Bộ mã nguồn website bán hàng\nhiện đại (Laravel + Vue.js)' // vi-only: preview demo data
        : asset.title;
    final pageColor = Color.alphaBlend(
      AppColors.borderSoft.withValues(alpha: .35),
      AppColors.surface,
    );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppColors.statusBarStyle.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: AppColors.surface,
        systemNavigationBarIconBrightness: Brightness.dark,
      ),
      child: Scaffold(
        backgroundColor: pageColor,
        body: SafeArea(
          bottom: false,
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(top: 1, bottom: 24),
            child: _ProductColumn(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      _ProductIconButton(
                        icon: HomeIcons.arrowLeft,
                        label: tr('Quay lại', 'Back'),
                        onPressed: () => context.canPop()
                            ? context.pop()
                            : context.go(RouteNames.home),
                      ),
                      const Spacer(),
                      _ProductIconButton(
                        icon: HomeIcons.share,
                        label: tr('Chia sẻ', 'Share'),
                        onPressed: _share,
                      ),
                      const SizedBox(width: 6),
                      PopupMenuButton<void>(
                        tooltip: tr('Tuỳ chọn khác', 'More options'),
                        icon: const Icon(Icons.more_horiz_rounded, size: 21),
                        style: IconButton.styleFrom(
                          fixedSize: const Size.square(44),
                          backgroundColor: AppColors.borderSoft,
                          foregroundColor: _ink,
                          side: BorderSide(color: AppColors.border),
                          shape: RoundedRectangleBorder(
                            borderRadius: AppRadius.cardSM,
                          ),
                        ),
                        itemBuilder: (_) => [
                          PopupMenuItem<void>(
                            onTap: () => context.push(
                              RouteNames.reportAssetPath(asset.id),
                            ),
                            child: Text(
                              tr('Báo cáo vi phạm', 'Report a violation'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 7),
                  ProductGallery(
                    cover: reference
                        ? null
                        : AssetThumb(
                            asset.kind,
                            coverAsset: asset.coverAsset,
                            imageUrl: asset.imageUrls.firstOrNull,
                            scale: 1.5,
                            fit: BoxFit.cover,
                          ),
                  ),
                  const SizedBox(height: 14),
                  Semantics(
                    header: true,
                    child: AppText.headingMD(
                      title,
                      color: _ink,
                      weight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 7),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      AppText(
                        asset.priceLabel,
                        style: AppTypography.sized(
                          20,
                          base: AppTypography.price,
                        ),
                      ),
                      if (reference && !store) ...[
                        Text(
                          formatVnd(2000000),
                          style: AppTypography.bodySM.copyWith(
                            color: AppColors.textSecondary,
                            decoration: TextDecoration.lineThrough,
                          ),
                        ),
                        _ProductPill(
                          '−26%',
                          color: AppColors.verifiedBg,
                          ink: Colors.teal,
                        ),
                      ],
                    ],
                  ),
                  if (asset.tags.isNotEmpty) ...[
                    const SizedBox(height: 11),
                    Wrap(
                      spacing: 5,
                      runSpacing: 5,
                      children: [
                        for (final tag in asset.tags) _ProductPill(tag),
                        if (reference) const _ProductPill('Responsive'),
                      ],
                    ),
                  ],
                  const SizedBox(height: 12),
                  _SellerCard(asset: asset, reference: reference),
                  if (asset.onchain) ...[
                    const SizedBox(height: 11),
                    const _TrustPanel(),
                  ],
                  const SizedBox(height: 5),
                  _ProductDescription(
                    asset: asset,
                    expanded: _expanded,
                    onToggle: () => setState(() => _expanded = !_expanded),
                  ),
                  if (widget.previews case final previews?) ...[
                    const SizedBox(height: 14),
                    previews,
                  ],
                  if (asset.fileCount > 0 ||
                      asset.files.isNotEmpty ||
                      asset.readme != null) ...[
                    const SizedBox(height: 14),
                    PackagePreview(asset),
                  ],
                ],
              ),
            ),
          ),
        ),
        bottomNavigationBar: DecoratedBox(
          decoration: BoxDecoration(
            color: AppColors.surface,
            border: Border(top: BorderSide(color: AppColors.borderSoft)),
          ),
          child: SafeArea(
            top: false,
            minimum: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.only(top: 11),
              child: _ProductColumn(
                child: store
                    ? _StoreProductBar(
                        price: asset.priceLabel,
                        onChat: reference || widget.inbox != null
                            ? _openChat
                            : null,
                      )
                    : Row(
                        children: [
                          _ProductIconButton(
                            icon: HomeIcons.messageCircle,
                            label: tr('Nhắn tin', 'Message'),
                            action: true,
                            onPressed: reference || widget.inbox != null
                                ? _openChat
                                : null,
                          ),
                          const SizedBox(width: 9),
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: () => context.push(
                                RouteNames.checkoutPath(asset.id),
                              ),
                              icon: const Icon(HomeIcons.shoppingBag, size: 20),
                              label: const Text('Mua ngay'),
                              style: FilledButton.styleFrom(
                                backgroundColor: AppColors.primary,
                                foregroundColor: AppColors.textOnDark,
                                minimumSize: const Size.fromHeight(50),
                                textStyle: AppTypography.labelLG,
                                shape: RoundedRectangleBorder(
                                  borderRadius: AppRadius.cardSM,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Bottom bar of the Play build: price and chat, no purchase (ADR-055).
class _StoreProductBar extends StatelessWidget {
  const _StoreProductBar({required this.price, required this.onChat});

  final String price;
  final VoidCallback? onChat;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            AppText.price(price),
            const SizedBox(height: 2),
            const StorePurchaseNotice(),
          ],
        ),
      ),
      const SizedBox(width: AppSpacing.sm),
      Flexible(
        child: FilledButton.icon(
          onPressed: onChat,
          icon: const Icon(HomeIcons.messageCircle, size: 18),
          label: Text(
            tr('Nhắn người bán', 'Message seller'),
            textAlign: TextAlign.center,
          ),
          style: FilledButton.styleFrom(
            backgroundColor: AppColors.primary,
            foregroundColor: AppColors.textOnDark,
            minimumSize: const Size(44, 48),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            textStyle: AppTypography.labelLG,
            shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
          ),
        ),
      ),
    ],
  );
}

class _ProductColumn extends StatelessWidget {
  const _ProductColumn({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Center(
    heightFactor: 1,
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 620),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screenH),
        child: child,
      ),
    ),
  );
}

class _ProductIconButton extends StatelessWidget {
  const _ProductIconButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    this.action = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final bool action;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: label,
    onPressed: onPressed,
    style: IconButton.styleFrom(
      fixedSize: action ? const Size(52, 50) : const Size.square(44),
      padding: EdgeInsets.zero,
      alignment: Alignment.center,
      backgroundColor: action
          ? AppColors.primary.withValues(alpha: .07)
          : AppColors.borderSoft,
      foregroundColor: action ? AppColors.primary : _ink,
      side: BorderSide(
        color: action
            ? AppColors.primary.withValues(alpha: .18)
            : AppColors.border,
      ),
      shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
    ),
    icon: Icon(icon, size: 21),
  );
}

class _ProductPill extends StatelessWidget {
  const _ProductPill(this.label, {this.color, this.ink});

  final String label;
  final Color? color; // null: AppColors.borderSoft, follows light/dark
  final Color? ink; // null: AppColors.textSecondary, follows light/dark

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: (color ?? AppColors.borderSoft),
      borderRadius: AppRadius.chip,
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: AppText.labelSM(label, color: (ink ?? AppColors.textSecondary)),
    ),
  );
}

class _SellerCard extends StatelessWidget {
  const _SellerCard({required this.asset, required this.reference});

  final MarketAsset asset;
  final bool reference;

  @override
  Widget build(BuildContext context) {
    final seller = Row(
      children: [
        Container(
          width: 37,
          height: 37,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [AppColors.secondary, AppColors.walletNavy],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: AppRadius.cardSM,
          ),
          child: reference
              ? const AppText.label('DS', color: AppColors.textOnDark)
              : const Icon(
                  HomeIcons.store,
                  size: 19,
                  color: AppColors.textOnDark,
                ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Flexible(
                    child: AppText.label(
                      asset.seller,
                      color: _ink,
                      weight: FontWeight.w800,
                    ),
                  ),
                  if (reference) ...[
                    const SizedBox(width: 4),
                    const Icon(
                      HomeIcons.circleCheck,
                      size: 13,
                      color: AppColors.primary,
                    ),
                  ],
                ],
              ),
              AppText.bodySM(
                reference ? 'Freelancer' : tr('Người bán', 'Seller'),
                color: AppColors.textSecondary,
              ),
            ],
          ),
        ),
      ],
    );
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 9),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.cardMD,
        border: Border.all(color: AppColors.border),
        boxShadow: AppShadows.card,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          seller,
          // The seller's rating (reviews are per user, not per asset).
          if (reference) ...[
            Divider(height: 12, color: AppColors.borderSoft),
            _SellerStat(
              icon: HomeIcons.star,
              iconColor: AppColors.warning,
              label: tr('4.8 (124 đánh giá)', '4.8 (124 reviews)'),
            ),
          ],
        ],
      ),
    );
  }
}

class _SellerStat extends StatelessWidget {
  const _SellerStat({required this.icon, required this.label, this.iconColor});

  final IconData icon;
  final String label;
  final Color? iconColor; // null: AppColors.textSecondary, follows light/dark

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 11, color: (iconColor ?? AppColors.textSecondary)),
      const SizedBox(width: 3),
      Flexible(child: AppText.bodySM(label, color: AppColors.textSecondary)),
    ],
  );
}

class _TrustPanel extends StatelessWidget {
  const _TrustPanel();

  @override
  Widget build(BuildContext context) {
    final rows = [
      (
        HomeIcons.shieldCheck,
        tr('Đã đăng ký trên blockchain', 'Registered on blockchain'),
        tr(
          'Có bản ghi trên blockchain (testnet).',
          'Has a blockchain record (testnet).',
        ),
        tr(
          'Tài sản này có bản ghi đăng ký trên blockchain mạng thử. Bản ghi không chứng minh ai là tác giả, nội dung có nguyên bản hay mã có vô hại không. Báo cáo kiểm tra từng mục nằm ở trang web Prova.',
          'This asset has a registration record on a test blockchain network. The record does not prove who the author is, whether the content is original or whether the code is safe. The item-by-item check report is on the Prova web.',
        ),
      ),
    ];
    return Material(
      color: Color.alphaBlend(
        AppColors.primary.withValues(alpha: .06),
        AppColors.surface,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: AppRadius.cardMD,
        side: BorderSide(color: AppColors.primary.withValues(alpha: .12)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 2),
        child: Column(
          children: [
            for (final (index, (icon, title, subtitle, info))
                in rows.indexed) ...[
              if (index != 0) Divider(height: 1, color: AppColors.border),
              InkWell(
                onTap: () => showDialog<void>(
                  context: context,
                  builder: (context) => AlertDialog(
                    title: Text(title),
                    content: Text(info),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.of(context).pop(),
                        child: Text(tr('Đóng', 'Close')),
                      ),
                    ],
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 9),
                  child: Row(
                    children: [
                      DecoratedBox(
                        decoration: BoxDecoration(
                          borderRadius: AppRadius.cardSM,
                          color: AppColors.primary.withValues(alpha: .08),
                        ),
                        child: SizedBox.square(
                          dimension: 31,
                          child: Center(
                            child: Icon(
                              icon,
                              size: 17,
                              color: AppColors.primary,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            AppText.labelSM(
                              title,
                              color: _ink,
                              weight: FontWeight.w800,
                            ),
                            const SizedBox(height: 2),
                            AppText(
                              subtitle,
                              style: AppTypography.sized(
                                11,
                                base: AppTypography.bodySM,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 5),
                      Icon(
                        HomeIcons.chevronRight,
                        color: AppColors.textSecondary,
                        size: 17,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ProductDescription extends StatelessWidget {
  const _ProductDescription({
    required this.asset,
    required this.expanded,
    required this.onToggle,
  });

  final MarketAsset asset;
  final bool expanded;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final description = asset.description;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: AppText.label(
                description == null
                    ? tr('Thông tin sản phẩm', 'Product details')
                    : tr('Mô tả sản phẩm', 'Product description'),
                color: _ink,
                weight: FontWeight.w800,
              ),
            ),
            if (description != null)
              TextButton(
                onPressed: onToggle,
                style: TextButton.styleFrom(
                  padding: const EdgeInsetsDirectional.only(start: 7),
                  minimumSize: const Size(44, 44),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AppText.labelSM(
                      expanded
                          ? tr('Thu gọn', 'Show less')
                          : tr('Xem thêm', 'Show more'),
                      color: AppColors.primary,
                    ),
                    if (!expanded) ...[
                      const SizedBox(width: 3),
                      const Icon(HomeIcons.arrowRight, size: 13),
                    ],
                  ],
                ),
              ),
          ],
        ),
        if (description != null)
          AppText(
            description,
            style: AppTypography.sized(11, base: AppTypography.bodySM),
            maxLines: expanded ? null : 3,
          ),
        if (expanded || description == null) ...[
          const SizedBox(height: 7),
          AppText.bodySM(
            tr(
              'Loại tài sản · ${asset.kind.label}',
              'Asset type · ${asset.kind.label}',
            ),
          ),
          const SizedBox(height: 3),
          AppText.bodySM(
            tr(
              'Giấy phép · ${asset.license.label}',
              'License · ${asset.license.label}',
            ),
          ),
        ],
      ],
    );
  }
}

String _size(int bytes) => bytes >= 1 << 20
    ? '${(bytes / (1 << 20)).toStringAsFixed(1)} MB'
    : '${(bytes / 1024).ceil()} KB';

/// What the package holds before buying (T8): file count, size, version,
/// how far the duplicate check went, languages, the file tree and README.
class PackagePreview extends StatelessWidget {
  const PackagePreview(this.asset, {super.key});
  final MarketAsset asset;

  static const _shownFiles = 8;

  @override
  Widget build(BuildContext context) {
    final total = asset.languages.values.fold(0, (a, b) => a + b);
    final languages = asset.languages.entries.toList()
      ..sort((a, b) => b.value.compareTo(a.value));
    final readme = asset.readme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppText.label(
          tr('Xem trước gói', 'Package preview'),
          color: _ink,
          weight: FontWeight.w800,
        ),
        const SizedBox(height: 4),
        AppText.bodySM(
          [
            if (asset.fileCount > 0)
              tr('${asset.fileCount} tệp', '${asset.fileCount} files'),
            if (asset.sizeBytes > 0) _size(asset.sizeBytes),
            tr('phiên bản ${asset.version}', 'version ${asset.version}'),
          ].join(' · '),
        ),
        if (languages.isNotEmpty && total > 0) ...[
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              for (final l in languages.take(4))
                Chip(
                  visualDensity: VisualDensity.compact,
                  label: Text('${l.key} ${(l.value * 100 / total).round()}%'),
                ),
            ],
          ),
        ],
        if (asset.files.isNotEmpty) ...[
          const SizedBox(height: 6),
          for (final f in asset.files.take(_shownFiles))
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Row(
                children: [
                  Icon(
                    Icons.insert_drive_file_outlined,
                    size: 14,
                    color: AppColors.textSecondary,
                  ),
                  const SizedBox(width: 5),
                  Expanded(child: AppText.bodySM(f.path, maxLines: 1)),
                ],
              ),
            ),
          if (asset.files.length > _shownFiles)
            AppText.bodySM(
              tr(
                'và ${asset.files.length - _shownFiles} tệp khác',
                'and ${asset.files.length - _shownFiles} more files',
              ),
            ),
        ],
        if (readme != null) ...[
          const SizedBox(height: 8),
          DecoratedBox(
            decoration: BoxDecoration(
              color: AppColors.surfaceSecondary,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: AppText(
                readme,
                style: AppTypography.sized(10.5, base: AppTypography.bodySM),
                maxLines: 12,
              ),
            ),
          ),
        ],
      ],
    );
  }
}
