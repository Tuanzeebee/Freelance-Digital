import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../marketplace/data/marketplace_preview.dart';
import 'widgets/home_app_bar.dart';
import 'widgets/hero_card.dart';
import 'widgets/project_card.dart';

/// Marketplace layout measured from the 354 × 817 reference.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, this.inbox});

  final InboxPreview? inbox;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  InboxPreview? _localInbox;
  InboxPreview get _inbox => widget.inbox ?? (_localInbox ??= InboxPreview());

  int _categoryIndex = 0;
  final _search = TextEditingController();
  final Set<int> _favourites = <int>{};

  /// Short chip labels for the asset types; each opens the Marketplace on it.
  static const _categories = <(String, AssetKind)>[
    ('Mã nguồn', AssetKind.sourceCode),
    ('Template', AssetKind.templateWeb),
    ('Ứng dụng', AssetKind.mobileApp),
    ('Workflow', AssetKind.workflow),
  ];

  void _openMarketplace({AssetKind? kind}) => context
      .push(RouteNames.marketplacePath(query: _search.text, type: kind?.api));
  static const _products = <(String, String, String, Rect)>[
    (
      'Bộ mã nguồn\nwebsite bán hàng',
      '1.490.000đ',
      '4.8 (124)',
      Rect.fromLTWH(21, 546, 130, 88)
    ),
    (
      'Dashboard Admin\nTemplate',
      '890.000đ',
      '4.7 (86)',
      Rect.fromLTWH(160, 546, 130, 88)
    ),
    // shortcut: the supplied reference clips this preview, replace with the full product image when available.
    (
      'Ứng dụng\nquản lý dự án',
      '1.290.000đ',
      '4.9 (52)',
      Rect.fromLTWH(303, 546, 51, 88)
    ),
  ];

  @override
  void dispose() {
    _search.dispose();
    _localInbox?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.sizeOf(context).width / 354;
    final textScale = math.max(1, MediaQuery.textScalerOf(context).scale(1));
    final query = _search.text.toLowerCase().trim();
    final visible = <int>[
      for (int i = 0; i < _products.length; i++)
        if (_products[i].$1.toLowerCase().contains(query)) i,
    ];
    final inset = EdgeInsets.symmetric(horizontal: 20 * scale);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
          statusBarColor: Colors.transparent,
          systemNavigationBarColor: Colors.white,
          systemNavigationBarIconBrightness: Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.white,
        body: SingleChildScrollView(
          key: const PageStorageKey('marketplace-scroll'),
          padding: EdgeInsets.only(
              top: math.max(57 * scale, MediaQuery.paddingOf(context).top),
              bottom: 24 * scale),
          child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Padding(
                    padding: inset,
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          ListenableBuilder(
                            listenable: _inbox,
                            builder: (context, _) => HomeAppBar(
                              scale: scale,
                              hasUnreadNotifications:
                                  _inbox.unreadNotifications > 0,
                              onOpenNotifications: () =>
                                  context.push(RouteNames.notifications),
                            ),
                          ),
                          SizedBox(height: 11 * scale),
                          Text('Xin chào!',
                              style: AppTypography.sized(20,
                                      base: AppTypography.bodyLG)
                                  .copyWith(
                                color: const Color(0xFF071330),
                                fontWeight: FontWeight.w700,
                                height: 1.2,
                              )),
                          SizedBox(height: 3 * scale),
                          Text(
                              'Khám phá tài sản số chất lượng\ncho công việc của bạn.',
                              style: AppTypography.sized(15,
                                      base: AppTypography.bodyLG)
                                  .copyWith(
                                color: const Color(0xFF7281A0),
                                height: 1.33,
                              )),
                          SizedBox(height: 12 * scale),
                          SizedBox(
                              height: 42 * scale * math.max(1, textScale / 1.5),
                              child: TextField(
                                controller: _search,
                                onChanged: (_) => setState(() {}),
                                textInputAction: TextInputAction.search,
                                onSubmitted: (_) => _openMarketplace(),
                                style: AppTypography.sized(12,
                                    base: AppTypography.bodyLG),
                                decoration: InputDecoration(
                                  hintText:
                                      'Tìm kiếm mã nguồn, template, ứng dụng...',
                                  hintStyle: AppTypography.sized(12,
                                          base: AppTypography.bodyLG)
                                      .copyWith(
                                    color: const Color(0xFF9DAAC3),
                                  ),
                                  filled: true,
                                  fillColor: const Color(0xFFF8FAFE),
                                  contentPadding: EdgeInsets.zero,
                                  prefixIcon: Icon(Icons.search_rounded,
                                      size: 21 * scale,
                                      color: const Color(0xFF68799B)),
                                  suffixIcon: IconButton(
                                      tooltip: 'Tìm trong Marketplace',
                                      onPressed: _openMarketplace,
                                      icon: Icon(Icons.tune_rounded,
                                          size: 21 * scale,
                                          color: const Color(0xFF68799B))),
                                  enabledBorder: OutlineInputBorder(
                                      borderRadius:
                                          BorderRadius.circular(16 * scale),
                                      borderSide: const BorderSide(
                                          color: Color(0xFFDCE3F0))),
                                  focusedBorder: OutlineInputBorder(
                                      borderRadius:
                                          BorderRadius.circular(16 * scale),
                                      borderSide: const BorderSide(
                                          color: Color(0xFF0067FF))),
                                ),
                              )),
                        ])),
                SizedBox(height: 12 * scale),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  padding: inset,
                  child: Row(
                      children:
                          List<Widget>.generate(_categories.length, (int i) {
                    final selected = i == _categoryIndex;
                    return Padding(
                      padding: EdgeInsets.only(right: i == 3 ? 0 : 8 * scale),
                      child: SizedBox(
                        width: (i == 0 ? 86 : 83) * scale,
                        height: 35 * scale * math.max(1, textScale / 1.5),
                        child: TextButton(
                          onPressed: () {
                            setState(() => _categoryIndex = i);
                            _openMarketplace(kind: _categories[i].$2);
                          },
                          style: TextButton.styleFrom(
                            backgroundColor: selected
                                ? const Color(0xFF0067FF)
                                : const Color(0xFFF5F7FB),
                            foregroundColor: selected
                                ? Colors.white
                                : const Color(0xFF485B7F),
                            padding: EdgeInsets.zero,
                            side: BorderSide(
                                color: selected
                                    ? const Color(0xFF0067FF)
                                    : const Color(0xFFE8EDF6)),
                            shape: RoundedRectangleBorder(
                                borderRadius:
                                    BorderRadius.circular(15 * scale)),
                            textStyle: AppTypography.sized(12,
                                    base: AppTypography.bodyLG)
                                .copyWith(
                              fontWeight:
                                  selected ? FontWeight.w600 : FontWeight.w400,
                            ),
                          ),
                          child: Text(_categories[i].$1),
                        ),
                      ),
                    );
                  })),
                ),
                SizedBox(height: 13 * scale),
                Padding(
                    padding: inset,
                    child: HeroCard(
                        scale: scale,
                        onExplorePressed: () =>
                            context.push(RouteNames.projectDetail))),
                SizedBox(height: 11 * scale),
                Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List<Widget>.generate(
                        4,
                        (int i) => Container(
                              margin:
                                  EdgeInsets.symmetric(horizontal: 3 * scale),
                              width: (i == 0 ? 10 : 6) * scale,
                              height: 6 * scale,
                              decoration: BoxDecoration(
                                  color: i == 0
                                      ? const Color(0xFF0067FF)
                                      : const Color(0xFFCED7EA),
                                  borderRadius:
                                      BorderRadius.circular(3 * scale)),
                            ))),
                SizedBox(height: 17 * scale),
                Padding(
                    padding: inset,
                    child: Row(children: <Widget>[
                      Expanded(
                          child: Text('Sản phẩm nổi bật',
                              style: AppTypography.sized(16,
                                      base: AppTypography.bodyLG)
                                  .copyWith(
                                color: const Color(0xFF071330),
                                fontWeight: FontWeight.w700,
                                height: 1.375,
                              ))),
                      InkWell(
                          onTap: () => context.push(RouteNames.marketplace),
                          child: Row(children: <Widget>[
                            Text('Xem tất cả',
                                style: AppTypography.sized(12,
                                        base: AppTypography.bodyLG)
                                    .copyWith(
                                  color: const Color(0xFF0067FF),
                                )),
                            SizedBox(width: 4 * scale),
                            Icon(Icons.arrow_forward_rounded,
                                size: 14 * scale,
                                color: const Color(0xFF0067FF)),
                          ])),
                    ])),
                SizedBox(height: 13 * scale),
                if (visible.isEmpty)
                  Padding(
                      padding: EdgeInsets.all(24 * scale),
                      child: const Text('Không tìm thấy sản phẩm.',
                          style: AppTypography.bodyMD))
                else
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: inset,
                    child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          for (final i in visible)
                            Padding(
                                padding: EdgeInsets.only(right: 10 * scale),
                                child: ProjectCard(
                                  title: _products[i].$1,
                                  priceLabel: _products[i].$2,
                                  ratingLabel: _products[i].$3,
                                  thumbnailRegion: _products[i].$4,
                                  favourite: _favourites.contains(i),
                                  scale: scale,
                                  onTap: () =>
                                      context.push(RouteNames.projectDetail),
                                  onFavouriteTap: () => setState(() {
                                    if (!_favourites.add(i)) {
                                      _favourites.remove(i);
                                    }
                                  }),
                                )),
                        ]),
                  ),
              ]),
        ),
      ),
    );
  }
}
