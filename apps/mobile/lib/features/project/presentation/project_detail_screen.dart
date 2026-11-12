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
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../marketplace/data/marketplace_preview.dart';
import '../../marketplace/presentation/widgets/asset_thumb.dart';
import 'widgets/product_media.dart';

const _ink = AppColors.gradientDarkStart;

class ProjectDetailScreen extends StatefulWidget {
  const ProjectDetailScreen({super.key, this.asset, this.inbox});

  final MarketAsset? asset;
  final InboxPreview? inbox;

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

  bool _favourite = false;
  bool _following = false;
  bool _expanded = false;

  void _openChat() {
    if (_isReference) {
      context.push(RouteNames.chatThreadPath('devstudio'));
      return;
    }
    final asset = _asset;
    final thread = widget.inbox!.openConversation(
      id: 'listing-${asset.id}',
      name: asset.seller,
      subject: asset.title,
    );
    context.push(RouteNames.chatThreadPath(thread.id));
  }

  Future<void> _share() async {
    await Clipboard.setData(ClipboardData(text: _asset.title));
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Đã sao chép tên sản phẩm.')));
  }

  @override
  Widget build(BuildContext context) {
    final asset = _asset;
    final reference = _isReference;
    final title = reference
        ? 'Bộ mã nguồn website bán hàng\nhiện đại (Laravel + Vue.js)'
        : asset.title;
    final pageColor = Color.alphaBlend(
      AppColors.borderSoft.withValues(alpha: .35),
      AppColors.surface,
    );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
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
                        label: 'Quay lại',
                        onPressed: () => context.canPop()
                            ? context.pop()
                            : context.go(RouteNames.home),
                      ),
                      const Spacer(),
                      _ProductIconButton(
                        icon: HomeIcons.heart,
                        label: _favourite ? 'Bỏ yêu thích' : 'Yêu thích',
                        selected: _favourite,
                        onPressed: () =>
                            setState(() => _favourite = !_favourite),
                      ),
                      const SizedBox(width: 9),
                      _ProductIconButton(
                        icon: HomeIcons.share,
                        label: 'Chia sẻ',
                        onPressed: _share,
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
                        formatVnd(asset.priceVnd),
                        style: AppTypography.sized(
                          20,
                          base: AppTypography.price,
                        ),
                      ),
                      if (reference) ...[
                        Text(
                          formatVnd(2000000),
                          style: AppTypography.bodySM.copyWith(
                            color: AppColors.textSecondary,
                            decoration: TextDecoration.lineThrough,
                          ),
                        ),
                        const _ProductPill(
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
                  _SellerCard(
                    asset: asset,
                    reference: reference,
                    following: _following,
                    onFollow: () => setState(() => _following = !_following),
                  ),
                  if (asset.onchain || reference) ...[
                    const SizedBox(height: 11),
                    _TrustPanel(onchain: asset.onchain, aiChecked: reference),
                  ],
                  const SizedBox(height: 5),
                  _ProductDescription(
                    asset: asset,
                    expanded: _expanded,
                    onToggle: () => setState(() => _expanded = !_expanded),
                  ),
                ],
              ),
            ),
          ),
        ),
        bottomNavigationBar: DecoratedBox(
          decoration: const BoxDecoration(
            color: AppColors.surface,
            border: Border(top: BorderSide(color: AppColors.borderSoft)),
          ),
          child: SafeArea(
            top: false,
            minimum: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.only(top: 11),
              child: _ProductColumn(
                child: Row(
                  children: [
                    _ProductIconButton(
                      icon: HomeIcons.messageCircle,
                      label: 'Nhắn tin',
                      action: true,
                      onPressed: reference || widget.inbox != null
                          ? _openChat
                          : null,
                    ),
                    const SizedBox(width: 9),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () =>
                            context.push(RouteNames.checkoutPath(asset.id)),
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
    this.selected = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final bool action;
  final bool selected;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: label,
    onPressed: onPressed,
    style: IconButton.styleFrom(
      fixedSize: action ? const Size(52, 50) : const Size.square(44),
      padding: EdgeInsets.zero,
      alignment: Alignment.center,
      backgroundColor: action || selected
          ? AppColors.primary.withValues(alpha: .07)
          : AppColors.borderSoft,
      foregroundColor: action || selected ? AppColors.primary : _ink,
      side: BorderSide(
        color: action || selected
            ? AppColors.primary.withValues(alpha: .18)
            : AppColors.border,
      ),
      shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
    ),
    icon: Icon(icon, size: 21),
  );
}

class _ProductPill extends StatelessWidget {
  const _ProductPill(
    this.label, {
    this.color = AppColors.borderSoft,
    this.ink = AppColors.textSecondary,
  });

  final String label;
  final Color color;
  final Color ink;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(color: color, borderRadius: AppRadius.chip),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: AppText.labelSM(label, color: ink),
    ),
  );
}

class _SellerCard extends StatelessWidget {
  const _SellerCard({
    required this.asset,
    required this.reference,
    required this.following,
    required this.onFollow,
  });

  final MarketAsset asset;
  final bool reference;
  final bool following;
  final VoidCallback onFollow;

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
                reference ? 'Freelancer · 312 sản phẩm' : 'Người bán',
                color: AppColors.textSecondary,
              ),
            ],
          ),
        ),
      ],
    );
    final follow = OutlinedButton(
      onPressed: onFollow,
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.primary,
        minimumSize: const Size(44, 44),
        padding: const EdgeInsets.symmetric(horizontal: 9),
        side: BorderSide(color: AppColors.primary.withValues(alpha: .38)),
        shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
        textStyle: AppTypography.labelSM,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!following) ...[
            const Icon(HomeIcons.plus, size: 12),
            const SizedBox(width: 2),
          ],
          Flexible(child: Text(following ? 'Đang theo dõi' : 'Theo dõi')),
        ],
      ),
    );
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 9),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.cardMD,
        border: Border.all(color: AppColors.border),
        boxShadow: AppShadows.card,
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final stacked =
              constraints.maxWidth <
              235 * MediaQuery.textScalerOf(context).scale(1);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (stacked) ...[
                seller,
                Align(alignment: AlignmentDirectional.centerEnd, child: follow),
              ] else
                Row(
                  children: [
                    Expanded(child: seller),
                    const SizedBox(width: 7),
                    follow,
                  ],
                ),
              const Divider(height: 12, color: AppColors.borderSoft),
              SizedBox(
                width: double.infinity,
                child: Wrap(
                  spacing: 8,
                  runSpacing: 5,
                  alignment: WrapAlignment.spaceBetween,
                  children: [
                    if (reference)
                      const _SellerStat(
                        icon: HomeIcons.star,
                        iconColor: AppColors.warning,
                        label: '4.8 (124 đánh giá)',
                      ),
                    _SellerStat(
                      icon: HomeIcons.box,
                      label: 'Đã bán ${asset.sales}${reference ? '+' : ''}',
                    ),
                    if (reference)
                      const _SellerStat(
                        icon: HomeIcons.clock,
                        label: 'Phản hồi <1h',
                      ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _SellerStat extends StatelessWidget {
  const _SellerStat({
    required this.icon,
    required this.label,
    this.iconColor = AppColors.textSecondary,
  });

  final IconData icon;
  final String label;
  final Color iconColor;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 11, color: iconColor),
      const SizedBox(width: 3),
      Flexible(child: AppText.bodySM(label, color: AppColors.textSecondary)),
    ],
  );
}

class _TrustPanel extends StatelessWidget {
  const _TrustPanel({required this.onchain, required this.aiChecked});

  final bool onchain;
  final bool aiChecked;

  @override
  Widget build(BuildContext context) {
    final rows = [
      if (onchain)
        (
          HomeIcons.shieldCheck,
          'Đã đăng ký trên blockchain',
          'Thông tin quyền sở hữu có thể xác minh on-chain.',
          'Tài sản này có trạng thái đăng ký on-chain trong dữ liệu xem trước.',
        ),
      if (aiChecked)
        (
          HomeIcons.sparkles,
          'Đã kiểm tra trùng lặp bằng AI',
          'Xem kết quả kiểm tra trong hồ sơ tài sản.',
          'Trạng thái kiểm tra AI được lấy từ dữ liệu mẫu của tài sản.',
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
              if (index != 0) const Divider(height: 1, color: AppColors.border),
              InkWell(
                onTap: () => showDialog<void>(
                  context: context,
                  builder: (context) => AlertDialog(
                    title: Text(title),
                    content: Text(info),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.of(context).pop(),
                        child: const Text('Đóng'),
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
                      const Icon(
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
                description == null ? 'Thông tin sản phẩm' : 'Mô tả sản phẩm',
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
                      expanded ? 'Thu gọn' : 'Xem thêm',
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
          AppText.bodySM('Loại tài sản · ${asset.kind.label}'),
          const SizedBox(height: 3),
          AppText.bodySM('Giấy phép · ${asset.license.label}'),
        ],
      ],
    );
  }
}
