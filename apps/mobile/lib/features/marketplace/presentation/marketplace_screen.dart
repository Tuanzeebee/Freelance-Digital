import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/ref_widgets.dart';
import '../../../shared/widgets/store_purchase_notice.dart';
import '../../home/presentation/widgets/bottom_nav_bar.dart';
import '../../home/presentation/widgets/home_app_bar.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/marketplace_preview.dart';
import '../providers/market_providers.dart';
import 'widgets/load_more.dart';
import 'widgets/market_asset_card.dart';
import '../../../core/config/app_prefs.dart';

/// Browse and search listed assets (asset-service search, the newest
/// listings when search is empty or down).
class MarketplaceScreen extends ConsumerStatefulWidget {
  const MarketplaceScreen({
    super.key,
    required this.inbox,
    this.initialQuery = '',
    this.initialKind,
  });

  final String initialQuery;
  final InboxPreview inbox;
  final AssetKind? initialKind;

  @override
  ConsumerState<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends ConsumerState<MarketplaceScreen> {
  /// The typed text reaches the server after a pause, not per keystroke.
  late String _query = widget.initialQuery;
  Timer? _debounce;
  List<MarketAsset> _last = const [];
  late final _search = TextEditingController(text: widget.initialQuery);
  final _scroll = ScrollController();
  late var _filter = MarketFilter(
    query: widget.initialQuery,
    kind: widget.initialKind,
    sort: widget.initialQuery.trim().isEmpty
        ? MarketSort.newest
        : MarketSort.relevance,
  );

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _set(MarketFilter next) {
    _debounce?.cancel();
    if (next.query != _query) {
      _debounce = Timer(const Duration(milliseconds: 400), () {
        if (mounted) setState(() => _query = _filter.query);
      });
    }
    setState(() => _filter = next);
  }

  void _clearAll() {
    _search.clear();
    _set(MarketFilter(sort: _filter.sort));
  }

  void _openTab(int index) {
    const paths = [
      RouteNames.home,
      RouteNames.marketplace,
      RouteNames.inbox,
      RouteNames.profile,
      RouteNames.more,
    ];
    if (paths[index] == RouteNames.marketplace) {
      _scroll.animateTo(
        0,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
    } else {
      context.go(paths[index]);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = RefTokens.scale(context, frame: 430);
    final inset = EdgeInsets.symmetric(horizontal: 17 * s);
    final gridInset = EdgeInsets.symmetric(horizontal: 12 * s);
    final key = _filter.copyWith(query: _query);
    final result = ref.watch(marketListingProvider(key));
    final listing = result.value;
    // Keep the last results on screen while the next search loads.
    final hits = listing?.items ?? _last;
    if (listing != null) _last = listing.items;
    final failed = result.hasError && !result.isLoading;
    final rows = (hits.length / 2).ceil();
    return Scaffold(
      backgroundColor: AppColors.surfaceSecondary,
      bottomNavigationBar: ListenableBuilder(
        listenable: widget.inbox,
        builder: (context, _) => HomeBottomNav(
          currentIndex: 1,
          unreadMessages: widget.inbox.unreadMessages,
          onTap: _openTab,
        ),
      ),
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
          child: SafeArea(
            bottom: false,
            child: LoadMoreScope(
              onNearEnd: () {
                if (!mounted) return;
                final now = _filter.copyWith(query: _query);
                ref.read(marketListingProvider(now).notifier).loadMore();
              },
              child: CustomScrollView(
                controller: _scroll,
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                slivers: [
                  SliverPadding(
                    padding: EdgeInsets.only(top: 5 * s),
                    sliver: SliverToBoxAdapter(
                      child: Padding(
                        padding: inset,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            ListenableBuilder(
                              listenable: widget.inbox,
                              builder: (context, _) => HomeAppBar(
                                scale: s,
                                hasUnreadNotifications:
                                    widget.inbox.unreadNotifications > 0,
                                onOpenNotifications: () =>
                                    context.push(RouteNames.notifications),
                                onOpenProfile: () =>
                                    context.go(RouteNames.profile),
                                onBack: () => context.canPop()
                                    ? context.pop()
                                    : context.go(RouteNames.home),
                              ),
                            ),
                            SizedBox(height: 6 * s),
                            Semantics(
                              header: true,
                              child: AppText.headingXL(
                                'Prova Marketplace',
                                color: RefTokens.ink,
                                weight: FontWeight.w800,
                              ),
                            ),
                            AppText.body(
                              storeBuildOf(context)
                                  ? tr(
                                      'Mã nguồn, template, ứng dụng và workflow từ người bán trên Prova.',
                                      'Source code, templates, apps and workflows from sellers on Prova.',
                                    )
                                  : tr(
                                      'Chợ tài sản số cho mã nguồn, template, ứng dụng và workflow, có bản ghi on-chain (testnet).',
                                      'A marketplace for source code, templates, apps and workflows, with on-chain records (testnet).',
                                    ),
                              color: RefTokens.cardMeta,
                            ),
                            SizedBox(height: 10 * s),
                            _searchField(s),
                          ],
                        ),
                      ),
                    ),
                  ),
                  SliverToBoxAdapter(child: _kindChips(s, inset)),
                  SliverToBoxAdapter(
                    child: _resultBar(
                      s,
                      gridInset,
                      hits.length,
                      more: listing?.hasMore ?? false,
                    ),
                  ),
                  if (failed)
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: inset,
                        child: AsyncView(
                          value: result,
                          onRetry: () =>
                              ref.invalidate(marketListingProvider(key)),
                          data: (_) => const SizedBox.shrink(),
                        ),
                      ),
                    )
                  else if (hits.isEmpty && result.isLoading)
                    const SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.all(32),
                        child: Center(child: CircularProgressIndicator()),
                      ),
                    )
                  else if (hits.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: _Empty(
                        scale: s,
                        canClear:
                            _filter.query.isNotEmpty ||
                            _filter.kind != null ||
                            _filter.sheetCount > 0,
                        onClear: _clearAll,
                      ),
                    )
                  else
                    SliverPadding(
                      padding: gridInset.copyWith(bottom: 14 * s),
                      sliver: SliverList.builder(
                        itemCount: rows,
                        itemBuilder: (context, row) => Padding(
                          padding: EdgeInsets.only(
                            bottom: row == rows - 1 ? 0 : 11 * s,
                          ),
                          child: IntrinsicHeight(
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                for (var c = 0; c < 2; c++) ...[
                                  if (c > 0) SizedBox(width: 12 * s),
                                  Expanded(
                                    child: row * 2 + c < hits.length
                                        ? _card(hits[row * 2 + c], s)
                                        : const SizedBox.shrink(),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  if (!failed && listing != null)
                    SliverPadding(
                      padding: gridInset.copyWith(bottom: 14 * s),
                      sliver: SliverToBoxAdapter(
                        child: LoadMoreFooter(
                          loading: listing.loadingMore,
                          failed: listing.moreFailed,
                          onRetry: () => ref
                              .read(marketListingProvider(key).notifier)
                              .loadMore(retry: true),
                          skeleton: Row(
                            children: [
                              Expanded(child: LoadMoreBlock(height: 200 * s)),
                              SizedBox(width: 12 * s),
                              Expanded(child: LoadMoreBlock(height: 200 * s)),
                            ],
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
    );
  }

  Widget _searchField(double s) {
    OutlineInputBorder border(Color color) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(30),
      borderSide: BorderSide(color: color),
    );
    return TextField(
      controller: _search,
      textInputAction: TextInputAction.search,
      onChanged: (query) => _set(_filter.copyWith(query: query)),
      style: AppTypography.bodyMD,
      decoration: InputDecoration(
        isDense: true,
        filled: true,
        fillColor: RefTokens.searchFill,
        hintText: tr(
          'Tìm kiếm mã nguồn, template, ứng dụng...',
          'Search source code, templates, apps...',
        ),
        hintStyle: AppTypography.bodyMD.copyWith(color: RefTokens.iconMuted),
        contentPadding: EdgeInsets.symmetric(vertical: 10 * s),
        prefixIcon: Icon(Icons.search_rounded, color: RefTokens.iconMuted),
        prefixIconConstraints: const BoxConstraints(minWidth: 44),
        suffixIconConstraints: const BoxConstraints(
          minWidth: 44,
          minHeight: 44,
        ),
        suffixIcon: IconButton(
          tooltip: tr('Bộ lọc', 'Filters'),
          onPressed: () => _openFilters(s),
          icon: Icon(
            Icons.tune_rounded,
            size: 22,
            color: _filter.sheetCount == 0 ? RefTokens.ink : RefTokens.blue,
          ),
        ),
        enabledBorder: border(RefTokens.searchBorder),
        focusedBorder: border(RefTokens.blue),
      ),
    );
  }

  Widget _card(MarketAsset asset, double s) => MarketAssetCard(
    asset,
    key: ValueKey(asset.id),
    scale: s,
    onTap: () => context.push(RouteNames.projectDetailPath(asset.id)),
  );

  Widget _kindChips(double s, EdgeInsets inset) {
    final kinds = <AssetKind?>[null, ...AssetKind.values];
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: inset,
      child: Row(
        children: [
          for (final (i, kind) in kinds.indexed)
            Padding(
              padding: EdgeInsets.only(
                right: i == kinds.length - 1 ? 0 : 6 * s,
              ),
              child: Semantics(
                selected: _filter.kind == kind,
                child: TextButton(
                  onPressed: () => _set(_filter.copyWith(kind: () => kind)),
                  style: TextButton.styleFrom(
                    minimumSize: Size(56 * s, 32 * s),
                    tapTargetSize: MaterialTapTargetSize.padded,
                    visualDensity: VisualDensity.standard,
                    padding: EdgeInsets.symmetric(
                      horizontal: 12 * s,
                      vertical: 5,
                    ),
                    foregroundColor: _filter.kind == kind
                        ? Colors.white
                        : RefTokens.ink,
                    backgroundColor: _filter.kind == kind
                        ? RefTokens.blue
                        : null,
                    side: BorderSide(
                      color: _filter.kind == kind
                          ? Colors.transparent
                          : RefTokens.searchBorder,
                    ),
                    textStyle: AppTypography.bodySM,
                  ),
                  child: Text(kind?.shortLabel ?? tr('Tất cả', 'All')),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _resultBar(
    double s,
    EdgeInsets inset,
    int total, {
    bool more = false,
  }) {
    final active = <(String, MarketFilter)>[
      if (_filter.band case final band?)
        (band.label, _filter.copyWith(band: () => null)),
    ];
    return Padding(
      padding: inset,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    more
                        ? tr('$total+ sản phẩm', '$total+ products')
                        : tr('$total sản phẩm', '$total products'),
                    style: AppTypography.price.copyWith(color: RefTokens.ink),
                  ),
                ),
              ),
              Flexible(
                child: Align(
                  alignment: Alignment.centerRight,
                  child: InkWell(
                    onTap: () => _openSort(s),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 44),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Flexible(
                            child: Wrap(
                              spacing: 4,
                              children: [
                                AppText.bodySM(
                                  tr('Sắp xếp:', 'Sort:'),
                                  color: RefTokens.ink,
                                ),
                                AppText.label(
                                  _filter.sort.label,
                                  color: RefTokens.blue,
                                ),
                              ],
                            ),
                          ),
                          SizedBox(width: 4 * s),
                          Icon(
                            Icons.expand_more_rounded,
                            size: 14 * s,
                            color: RefTokens.blue,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          if (active.isNotEmpty)
            Wrap(
              spacing: 5 * s,
              children: [
                for (final (label, without) in active)
                  RefTag(
                    label,
                    scale: s,
                    removeTooltip: tr('Bỏ lọc $label', 'Remove filter $label'),
                    onRemove: () => _set(without),
                  ),
              ],
            ),
        ],
      ),
    );
  }

  Future<void> _openSort(double s) async {
    final sort = await showModalBottomSheet<MarketSort>(
      context: context,
      showDragHandle: true,
      backgroundColor: AppColors.surface,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: EdgeInsets.fromLTRB(20 * s, 0, 20 * s, 8 * s),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  tr('Sắp xếp theo', 'Sort by'),
                  style: RefTokens.text(
                    16,
                    weight: FontWeight.w700,
                    height: 1.375,
                  ),
                ),
              ),
            ),
            for (final option in MarketSort.values)
              ListTile(
                contentPadding: EdgeInsets.symmetric(horizontal: 20 * s),
                title: Text(
                  option.label,
                  style: RefTokens.text(
                    14,
                    color: option == _filter.sort
                        ? RefTokens.blue
                        : RefTokens.ink,
                    weight: option == _filter.sort
                        ? FontWeight.w600
                        : FontWeight.w400,
                  ),
                ),
                selected: option == _filter.sort,
                trailing: option == _filter.sort
                    ? Icon(
                        Icons.check_rounded,
                        size: 21 * s,
                        color: RefTokens.blue,
                      )
                    : null,
                onTap: () => Navigator.pop(context, option),
              ),
            SizedBox(height: 8 * s),
          ],
        ),
      ),
    );
    if (mounted && sort != null) _set(_filter.copyWith(sort: sort));
  }

  Future<void> _openFilters(double s) async {
    final next = await showModalBottomSheet<MarketFilter>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: AppColors.surface,
      builder: (_) => _FilterSheet(filter: _filter, assets: _last, scale: s),
    );
    if (mounted && next != null) _set(next);
  }
}

class _FilterSheet extends StatefulWidget {
  const _FilterSheet({
    required this.filter,
    required this.assets,
    required this.scale,
  });
  final MarketFilter filter;
  final List<MarketAsset> assets;
  final double scale;

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  late var _draft = widget.filter;

  @override
  Widget build(BuildContext context) {
    final s = widget.scale;
    final count = _draft.apply(widget.assets).length;
    Widget label(String text) => Padding(
      padding: EdgeInsets.only(bottom: 9 * s),
      child: Text(text, style: RefTokens.text(14, weight: FontWeight.w700)),
    );
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20 * s, 0, 20 * s, 8 * s),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              tr('Bộ lọc', 'Filters'),
              style: RefTokens.text(16, weight: FontWeight.w700, height: 1.375),
            ),
            SizedBox(height: 17 * s),
            label(tr('Khoảng giá', 'Price range')),
            Wrap(
              spacing: 8 * s,
              runSpacing: 8 * s,
              children: [
                for (final band in PriceBand.values)
                  RefChip(
                    label: band.label,
                    scale: s,
                    selected: _draft.band == band,
                    onTap: () => setState(
                      () => _draft = _draft.copyWith(
                        band: () => _draft.band == band ? null : band,
                      ),
                    ),
                  ),
              ],
            ),
            SizedBox(height: 13 * s),
            Row(
              children: [
                Expanded(
                  child: RefTonalButton(
                    label: tr('Xoá bộ lọc', 'Clear filters'),
                    scale: s,
                    onPressed: _draft.sheetCount == 0
                        ? null
                        : () => setState(() => _draft = _draft.clearSheet()),
                  ),
                ),
                SizedBox(width: 12 * s),
                Expanded(
                  child: RefCtaButton(
                    label: tr('Xem $count kết quả', 'Show $count results'),
                    scale: s,
                    onPressed: () => Navigator.pop(context, _draft),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty({
    required this.scale,
    required this.canClear,
    required this.onClear,
  });
  final double scale;
  final bool canClear;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final s = scale;
    return Padding(
      padding: EdgeInsets.fromLTRB(24 * s, 24 * s, 24 * s, 48 * s),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.search_off_rounded, size: 40 * s, color: RefTokens.hint),
          SizedBox(height: 13 * s),
          Text(
            tr('Không có tài sản khớp', 'No matching assets'),
            textAlign: TextAlign.center,
            style: RefTokens.text(14, weight: FontWeight.w700),
          ),
          SizedBox(height: 5 * s),
          Text(
            tr(
              'Thử từ khoá ngắn hơn, tên công nghệ tiếng Anh, hoặc bỏ bớt bộ lọc.',
              'Try a shorter keyword, a technology name, or fewer filters.',
            ),
            textAlign: TextAlign.center,
            style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5),
          ),
          if (canClear) ...[
            SizedBox(height: 17 * s),
            RefOutlinedButton(
              label: tr('Xoá tìm kiếm và bộ lọc', 'Clear search and filters'),
              scale: s,
              onPressed: onClear,
            ),
          ],
        ],
      ),
    );
  }
}
