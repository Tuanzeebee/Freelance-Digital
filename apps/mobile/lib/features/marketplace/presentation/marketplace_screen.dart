import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/ref_widgets.dart';
import '../../home/presentation/widgets/bottom_nav_bar.dart';
import '../../home/presentation/widgets/home_app_bar.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/marketplace_preview.dart';
import 'widgets/market_asset_card.dart';

/// Browse and search listed assets.
class MarketplaceScreen extends StatefulWidget {
  MarketplaceScreen({
    super.key,
    required this.inbox,
    this.initialQuery = '',
    this.initialKind,
    List<MarketAsset>? assets,
  }) : assets = assets ?? MarketplacePreview.assets;

  final String initialQuery;
  final InboxPreview inbox;
  final AssetKind? initialKind;
  final List<MarketAsset> assets;

  @override
  State<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends State<MarketplaceScreen> {
  late final _search = TextEditingController(text: widget.initialQuery);
  final _scroll = ScrollController();
  late var _filter = MarketFilter(
    query: widget.initialQuery,
    kind: widget.initialKind,
    sort: widget.initialQuery.trim().isEmpty
        ? MarketSort.newest
        : MarketSort.relevance,
  );
  final _favourites = <String>{};

  @override
  void dispose() {
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _set(MarketFilter next) => setState(() => _filter = next);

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
    final hits = _filter.apply(widget.assets);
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
            child: CustomScrollView(
              controller: _scroll,
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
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
                            child: const AppText.headingXL(
                              'Prova Marketplace',
                              color: RefTokens.ink,
                              weight: FontWeight.w800,
                            ),
                          ),
                          const AppText.body(
                            'Chợ tài sản số cho mã nguồn, template, ứng dụng và '
                            'workflow — xác thực on-chain, giao dịch an toàn.',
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
                  child: _resultBar(s, gridInset, hits.length),
                ),
                if (hits.isEmpty)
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
              ],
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
        hintText: 'Tìm kiếm mã nguồn, template, ứng dụng...',
        hintStyle: AppTypography.bodyMD.copyWith(color: RefTokens.iconMuted),
        contentPadding: EdgeInsets.symmetric(vertical: 10 * s),
        prefixIcon: const Icon(
          Icons.search_rounded,
          color: RefTokens.iconMuted,
        ),
        prefixIconConstraints: const BoxConstraints(minWidth: 44),
        suffixIconConstraints: const BoxConstraints(
          minWidth: 44,
          minHeight: 44,
        ),
        suffixIcon: IconButton(
          tooltip: 'Bộ lọc',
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
    favourite: _favourites.contains(asset.id),
    onFavouriteTap: () => setState(() {
      if (!_favourites.add(asset.id)) _favourites.remove(asset.id);
    }),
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
                  child: Text(kind?.shortLabel ?? 'Tất cả'),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _resultBar(double s, EdgeInsets inset, int total) {
    final active = <(String, MarketFilter)>[
      if (_filter.band case final band?)
        (band.label, _filter.copyWith(band: () => null)),
      for (final license in _filter.licenses)
        (
          'Giấy phép ${license.label.toLowerCase()}',
          _filter.copyWith(licenses: {..._filter.licenses}..remove(license)),
        ),
      if (_filter.onchainOnly)
        ('Đã đăng ký on-chain', _filter.copyWith(onchainOnly: false)),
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
                    '$total sản phẩm',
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
                                const AppText.bodySM(
                                  'Sắp xếp:',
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
                    removeTooltip: 'Bỏ lọc $label',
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
      backgroundColor: Colors.white,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: EdgeInsets.fromLTRB(20 * s, 0, 20 * s, 8 * s),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  'Sắp xếp theo',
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
      backgroundColor: Colors.white,
      builder: (_) =>
          _FilterSheet(filter: _filter, assets: widget.assets, scale: s),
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
              'Bộ lọc',
              style: RefTokens.text(16, weight: FontWeight.w700, height: 1.375),
            ),
            SizedBox(height: 17 * s),
            label('Khoảng giá'),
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
            SizedBox(height: 21 * s),
            label('Giấy phép sử dụng'),
            Wrap(
              spacing: 8 * s,
              runSpacing: 8 * s,
              children: [
                for (final license in AssetLicense.values)
                  RefChip(
                    label: license.label,
                    scale: s,
                    selected: _draft.licenses.contains(license),
                    onTap: () => setState(() {
                      final next = {..._draft.licenses};
                      if (!next.remove(license)) next.add(license);
                      _draft = _draft.copyWith(licenses: next);
                    }),
                  ),
              ],
            ),
            SizedBox(height: 13 * s),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _draft.onchainOnly,
              activeTrackColor: RefTokens.blue,
              inactiveThumbColor: RefTokens.hint,
              inactiveTrackColor: RefTokens.chipBg,
              trackOutlineColor: WidgetStateProperty.resolveWith(
                (states) => states.contains(WidgetState.selected)
                    ? Colors.transparent
                    : RefTokens.chipBorder,
              ),
              onChanged: (v) =>
                  setState(() => _draft = _draft.copyWith(onchainOnly: v)),
              title: Text(
                'Chỉ tài sản đã đăng ký on-chain',
                style: RefTokens.text(14, weight: FontWeight.w600),
              ),
              subtitle: Text(
                'Quyền sở hữu được ghi trên Avalanche, không thể làm giả.',
                style: RefTokens.text(12, color: RefTokens.muted),
              ),
            ),
            SizedBox(height: 13 * s),
            Row(
              children: [
                Expanded(
                  child: RefTonalButton(
                    label: 'Xoá bộ lọc',
                    scale: s,
                    onPressed: _draft.sheetCount == 0
                        ? null
                        : () => setState(() => _draft = _draft.clearSheet()),
                  ),
                ),
                SizedBox(width: 12 * s),
                Expanded(
                  child: RefCtaButton(
                    label: 'Xem $count kết quả',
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
            'Không có tài sản khớp',
            textAlign: TextAlign.center,
            style: RefTokens.text(14, weight: FontWeight.w700),
          ),
          SizedBox(height: 5 * s),
          Text(
            'Thử từ khoá ngắn hơn, tên công nghệ tiếng Anh, hoặc bỏ bớt bộ lọc.',
            textAlign: TextAlign.center,
            style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5),
          ),
          if (canClear) ...[
            SizedBox(height: 17 * s),
            RefOutlinedButton(
              label: 'Xoá tìm kiếm và bộ lọc',
              scale: s,
              onPressed: onClear,
            ),
          ],
        ],
      ),
    );
  }
}
