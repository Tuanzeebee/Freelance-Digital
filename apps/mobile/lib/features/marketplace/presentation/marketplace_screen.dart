import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/ref_tokens.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/ref_widgets.dart';
import '../data/marketplace_preview.dart';
import 'widgets/market_asset_card.dart';

/// Browse and search listed assets (web: AssetMarketplaceView +
/// AssetSearchView), drawn with the Home template (`RefTokens`).
class MarketplaceScreen extends StatefulWidget {
  MarketplaceScreen({
    super.key,
    this.initialQuery = '',
    this.initialKind,
    List<MarketAsset>? assets,
  }) : assets = assets ?? MarketplacePreview.assets;

  final String initialQuery;
  final AssetKind? initialKind;
  final List<MarketAsset> assets;

  @override
  State<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends State<MarketplaceScreen> {
  late final _search = TextEditingController(text: widget.initialQuery);
  late var _filter =
      MarketFilter(query: widget.initialQuery, kind: widget.initialKind);
  final _favourites = <String>{};

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _set(MarketFilter next) => setState(() => _filter = next);

  void _clearAll() {
    _search.clear();
    _set(MarketFilter(sort: _filter.sort));
  }

  @override
  Widget build(BuildContext context) {
    final s = RefTokens.scale(context);
    final inset = EdgeInsets.symmetric(horizontal: 20 * s);
    final hits = _filter.apply(widget.assets);
    final rows = (hits.length / 2).ceil();
    final padding = MediaQuery.paddingOf(context);
    return Scaffold(
      backgroundColor: Colors.white,
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: RefTokens.maxWidth),
          child: CustomScrollView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            slivers: [
              SliverPadding(
                padding: EdgeInsets.only(top: math.max(46 * s, padding.top)),
                sliver: SliverToBoxAdapter(
                  child: Padding(
                    padding: inset,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        RefHeader(scale: s, fallback: RouteNames.home),
                        SizedBox(height: 12 * s),
                        RefSearchField(
                          controller: _search,
                          scale: s,
                          hint: 'Tìm kiếm mã nguồn, template, ứng dụng...',
                          onChanged: (q) => _set(_filter.copyWith(query: q)),
                          suffix: IconButton(
                            tooltip: 'Bộ lọc',
                            onPressed: () => _openFilters(s),
                            icon: Icon(Icons.tune_rounded,
                                size: 21 * s, color: RefTokens.iconMuted),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(child: SizedBox(height: 12 * s)),
              SliverToBoxAdapter(child: _kindChips(s, inset)),
              SliverToBoxAdapter(child: SizedBox(height: 17 * s)),
              SliverToBoxAdapter(child: _resultBar(s, inset, hits.length)),
              if (hits.isEmpty)
                SliverFillRemaining(
                  hasScrollBody: false,
                  child: _Empty(
                    scale: s,
                    canClear: _filter.query.isNotEmpty ||
                        _filter.kind != null ||
                        _filter.sheetCount > 0,
                    onClear: _clearAll,
                  ),
                )
              else
                SliverPadding(
                  padding: inset.copyWith(
                      top: 13 * s, bottom: 24 * s + padding.bottom),
                  sliver: SliverList.builder(
                    itemCount: rows,
                    itemBuilder: (context, row) => Padding(
                      padding:
                          EdgeInsets.only(bottom: row == rows - 1 ? 0 : 10 * s),
                      child: IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (var c = 0; c < 2; c++) ...[
                              if (c > 0) SizedBox(width: 10 * s),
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
        onTap: () => context.push(RouteNames.projectDetail),
      );

  Widget _kindChips(double s, EdgeInsets inset) {
    final kinds = <AssetKind?>[null, ...AssetKind.values];
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: inset,
      child: Row(children: [
        for (final (i, kind) in kinds.indexed)
          Padding(
            padding: EdgeInsets.only(right: i == kinds.length - 1 ? 0 : 8 * s),
            child: RefChip(
              label: kind?.shortLabel ?? 'Tất cả',
              width: i == 0 ? 86 : 83,
              selected: _filter.kind == kind,
              scale: s,
              onTap: () => _set(_filter.copyWith(kind: () => kind)),
            ),
          ),
      ]),
    );
  }

  Widget _resultBar(double s, EdgeInsets inset, int total) {
    final active = <(String, MarketFilter)>[
      if (_filter.band case final band?)
        (band.label, _filter.copyWith(band: () => null)),
      for (final license in _filter.licenses)
        (
          'Giấy phép ${license.label.toLowerCase()}',
          _filter.copyWith(licenses: {..._filter.licenses}..remove(license))
        ),
      if (_filter.onchainOnly)
        ('Đã đăng ký on-chain', _filter.copyWith(onchainOnly: false)),
    ];
    return Padding(
      padding: inset,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Semantics(
              liveRegion: true,
              child: Text('$total sản phẩm',
                  style: RefTokens.text(16,
                      weight: FontWeight.w700, height: 1.375)),
            ),
          ),
          Flexible(
            child: Align(
              alignment: Alignment.centerRight,
              child: InkWell(
                onTap: () => _openSort(s),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 44),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Flexible(
                      child: Text(_filter.sort.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: RefTokens.text(12, color: RefTokens.blue)),
                    ),
                    SizedBox(width: 4 * s),
                    Icon(Icons.expand_more_rounded,
                        size: 14 * s, color: RefTokens.blue),
                  ]),
                ),
              ),
            ),
          ),
        ]),
        if (active.isNotEmpty)
          Wrap(spacing: 5 * s, children: [
            for (final (label, without) in active)
              RefTag(label,
                  scale: s,
                  removeTooltip: 'Bỏ lọc $label',
                  onRemove: () => _set(without)),
          ]),
      ]),
    );
  }

  Future<void> _openSort(double s) async {
    final sort = await showModalBottomSheet<MarketSort>(
      context: context,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: EdgeInsets.fromLTRB(20 * s, 0, 20 * s, 8 * s),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text('Sắp xếp theo',
                  style: RefTokens.text(16,
                      weight: FontWeight.w700, height: 1.375)),
            ),
          ),
          for (final option in MarketSort.values)
            ListTile(
              contentPadding: EdgeInsets.symmetric(horizontal: 20 * s),
              title: Text(option.label,
                  style: RefTokens.text(14,
                      color: option == _filter.sort
                          ? RefTokens.blue
                          : RefTokens.ink,
                      weight: option == _filter.sort
                          ? FontWeight.w600
                          : FontWeight.w400)),
              selected: option == _filter.sort,
              trailing: option == _filter.sort
                  ? Icon(Icons.check_rounded,
                      size: 21 * s, color: RefTokens.blue)
                  : null,
              onTap: () => Navigator.pop(context, option),
            ),
          SizedBox(height: 8 * s),
        ]),
      ),
    );
    if (sort != null) _set(_filter.copyWith(sort: sort));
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
    if (next != null) _set(next);
  }
}

class _FilterSheet extends StatefulWidget {
  const _FilterSheet(
      {required this.filter, required this.assets, required this.scale});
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
            Text('Bộ lọc',
                style:
                    RefTokens.text(16, weight: FontWeight.w700, height: 1.375)),
            SizedBox(height: 17 * s),
            label('Khoảng giá'),
            Wrap(spacing: 8 * s, runSpacing: 8 * s, children: [
              for (final band in PriceBand.values)
                RefChip(
                  label: band.label,
                  scale: s,
                  selected: _draft.band == band,
                  onTap: () => setState(() => _draft = _draft.copyWith(
                      band: () => _draft.band == band ? null : band)),
                ),
            ]),
            SizedBox(height: 21 * s),
            label('Giấy phép sử dụng'),
            Wrap(spacing: 8 * s, runSpacing: 8 * s, children: [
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
            ]),
            SizedBox(height: 13 * s),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _draft.onchainOnly,
              activeTrackColor: RefTokens.blue,
              inactiveThumbColor: RefTokens.hint,
              inactiveTrackColor: RefTokens.chipBg,
              trackOutlineColor: WidgetStateProperty.resolveWith((states) =>
                  states.contains(WidgetState.selected)
                      ? Colors.transparent
                      : RefTokens.chipBorder),
              onChanged: (v) =>
                  setState(() => _draft = _draft.copyWith(onchainOnly: v)),
              title: Text('Chỉ tài sản đã đăng ký on-chain',
                  style: RefTokens.text(14, weight: FontWeight.w600)),
              subtitle: Text(
                  'Quyền sở hữu được ghi trên Avalanche, không thể làm giả.',
                  style: RefTokens.text(12, color: RefTokens.muted)),
            ),
            SizedBox(height: 13 * s),
            Row(children: [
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
            ]),
          ],
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty(
      {required this.scale, required this.canClear, required this.onClear});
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
          Text('Không có tài sản khớp',
              textAlign: TextAlign.center,
              style: RefTokens.text(14, weight: FontWeight.w700)),
          SizedBox(height: 5 * s),
          Text(
              'Thử từ khoá ngắn hơn, tên công nghệ tiếng Anh, hoặc bỏ bớt bộ lọc.',
              textAlign: TextAlign.center,
              style: RefTokens.text(12.5, color: RefTokens.muted, height: 1.5)),
          if (canClear) ...[
            SizedBox(height: 17 * s),
            RefOutlinedButton(
                label: 'Xoá tìm kiếm và bộ lọc', scale: s, onPressed: onClear),
          ],
        ],
      ),
    );
  }
}
