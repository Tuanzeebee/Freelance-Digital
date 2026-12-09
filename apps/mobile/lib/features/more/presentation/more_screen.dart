import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../account_settings/presentation/widgets/prova_settings_widgets.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../home/presentation/widgets/home_navigation_header.dart';
import '../../inbox/data/inbox_preview.dart';
import 'widgets/more_menu.dart';
import '../../../core/config/app_prefs.dart';

/// Function directory. Custom shortcuts stay on this device for this session.
class MoreScreen extends ConsumerStatefulWidget {
  const MoreScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  ConsumerState<MoreScreen> createState() => _MoreScreenState();
}

class _MoreScreenState extends ConsumerState<MoreScreen> {
  final _search = TextEditingController();
  final _searchFocus = FocusNode();
  final _quickIds = quickMenu.map((entry) => entry.id).toSet();
  String _query = '';
  bool _showSearch = false;

  @override
  void dispose() {
    _search.dispose();
    _searchFocus.dispose();
    super.dispose();
  }

  void _clearSearch() {
    _search.clear();
    setState(() => _query = '');
  }

  void _closeSearch() {
    _searchFocus.unfocus();
    _search.clear();
    setState(() {
      _query = '';
      _showSearch = false;
    });
  }

  bool _onScroll(UserScrollNotification notification) {
    if (notification.depth != 0 ||
        notification.metrics.axis != Axis.vertical ||
        notification.direction == ScrollDirection.idle) {
      return false;
    }
    final show = notification.direction == ScrollDirection.reverse;
    if (_showSearch != show) {
      if (show) {
        setState(() => _showSearch = true);
      } else {
        _closeSearch();
      }
    }
    return false;
  }

  Future<void> _customize() async {
    final draft = {..._quickIds};
    final selected = await showProvaSettingsSheet<Set<String>>(
      context,
      title: tr('Tùy chỉnh truy cập nhanh', 'Customize quick access'),
      content: (sheetContext) => StatefulBuilder(
        builder: (_, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppText.bodySM(
              tr(
                'Chọn các mục muốn hiển thị. Lựa chọn áp dụng trong phiên này.',
                'Pick the items to show. Your choice lasts for this session.',
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            for (final entry in quickMenu)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                title: AppText.body(entry.title, color: AppColors.textPrimary),
                value: draft.contains(entry.id),
                onChanged: (selected) => update(() {
                  if (selected == true) {
                    draft.add(entry.id);
                  } else {
                    draft.remove(entry.id);
                  }
                }),
              ),
            TextButton(
              onPressed: () => update(() {
                draft
                  ..clear()
                  ..addAll(quickMenu.map((entry) => entry.id));
              }),
              child: Text(tr('Khôi phục mặc định', 'Restore defaults')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(sheetContext, draft),
              child: Text(tr('Lưu thay đổi', 'Save changes')),
            ),
          ],
        ),
      ),
    );
    if (mounted && selected != null) {
      setState(
        () => _quickIds
          ..clear()
          ..addAll(selected),
      );
    }
  }

  void _open(MoreMenuEntry entry) {
    FocusManager.instance.primaryFocus?.unfocus();
    if (entry.route != null) {
      context.push(entry.route!);
      return;
    }
    switch (entry.id) {
      case 'language':
        showProvaLanguage(context);
      case 'support':
        _showHelp();
    }
  }

  void _showHelp() => showProvaSettingsSheet<void>(
    context,
    title: tr('Trung tâm trợ giúp', 'Help center'),
    content: (sheetContext) => Column(
      children: [
        for (final (label, description, path) in [
          (
            storeBuildOf(context)
                ? tr('Xem tài sản số', 'Browse digital assets')
                : tr('Hướng dẫn mua tài sản số', 'How to buy digital assets'),
            storeBuildOf(context)
                ? tr(
                    'Xem sản phẩm và thông tin người bán.',
                    'See products and seller details.',
                  )
                : tr(
                    'Xem sản phẩm, tạo đơn và thanh toán.',
                    'See products, place an order and pay.',
                  ),
            RouteNames.marketplace,
          ),
          (
            tr('Thuê Freelancer', 'Hire a freelancer'),
            tr(
              'Đăng Job và nhận đề xuất phù hợp.',
              'Post a job and get matching proposals.',
            ),
            RouteNames.jobCreate,
          ),
          (
            tr('Bảo mật tài khoản', 'Account security'),
            tr(
              'Xem các lựa chọn bảo vệ tài khoản.',
              'See the ways to protect your account.',
            ),
            RouteNames.settings,
          ),
        ])
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: AppText.body(label, color: AppColors.textPrimary),
            subtitle: AppText.bodySM(description),
            trailing: const Icon(HomeIcons.chevronRight, size: 18),
            onTap: () {
              Navigator.pop(sheetContext);
              context.push(path);
            },
          ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final query = foldVietnamese(_query.trim());
    final store = storeBuildOf(context);
    bool matches(MoreMenuEntry entry) =>
        foldVietnamese('${entry.title} ${entry.subtitle}').contains(query);
    final quick = quickMenu
        .map((entry) => entry.display(storeBuild: store))
        .where(
          (entry) =>
              query.isEmpty ? _quickIds.contains(entry.id) : matches(entry),
        )
        .toList();
    final utilities = utilityMenu
        .map((entry) => entry.display(storeBuild: store))
        .where(matches)
        .toList();
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppColors.statusBarStyle.copyWith(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness:
            AppColors.statusBarStyle.statusBarIconBrightness,
        statusBarBrightness: Brightness.light,
        systemNavigationBarColor: AppColors.surface,
      ),
      child: Scaffold(
        appBar: ProvaTabAppBar.plain(
          inbox: widget.inbox,
          onSearch: () {
            setState(() => _showSearch = true);
            _searchFocus.requestFocus();
          },
          inlineSearch: _showSearch
              ? _MoreHeaderSearch(
                  controller: _search,
                  focusNode: _searchFocus,
                  onChanged: (value) => setState(() => _query = value),
                  onClear: _query.isEmpty ? _closeSearch : _clearSearch,
                  hasQuery: _query.isNotEmpty,
                )
              : null,
        ),
        backgroundColor: AppColors.surfaceSecondary,
        body: Stack(
          fit: StackFit.expand,
          children: [
            Opacity(
              opacity: 0.12,
              child: Image.asset(
                'assets/images/home/background.png',
                fit: BoxFit.cover,
                excludeFromSemantics: true,
              ),
            ),
            SafeArea(
              top: false,
              bottom: false,
              child: NotificationListener<UserScrollNotification>(
                onNotification: _onScroll,
                child: SingleChildScrollView(
                  key: const PageStorageKey('more-scroll'),
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: EdgeInsets.only(
                    top: AppSpacing.md,
                    bottom:
                        AppSpacing.xxl +
                        MediaQuery.viewPaddingOf(context).bottom,
                  ),
                  child: ResponsiveCenter(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.sm,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (query.isNotEmpty &&
                              quick.isEmpty &&
                              utilities.isEmpty)
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                vertical: AppSpacing.x3l,
                              ),
                              child: Column(
                                children: [
                                  Icon(
                                    HomeIcons.search,
                                    color: AppColors.textSecondary,
                                    size: 32,
                                  ),
                                  const SizedBox(height: AppSpacing.md),
                                  AppText.headingMD(
                                    tr(
                                      'Không tìm thấy chức năng',
                                      'No matching feature',
                                    ),
                                  ),
                                  const SizedBox(height: AppSpacing.sm),
                                  AppText.body(
                                    tr(
                                      'Thử tên chức năng hoặc từ khóa khác.',
                                      'Try another feature name or keyword.',
                                    ),
                                    align: TextAlign.center,
                                  ),
                                ],
                              ),
                            ),
                          if (query.isEmpty || quick.isNotEmpty)
                            _MenuGroup(
                              title: tr('Truy cập nhanh', 'Quick access'),
                              entries: quick,
                              onOpen: _open,
                              action: TextButton(
                                onPressed: _customize,
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(tr('Tùy chỉnh', 'Customize')),
                                    const SizedBox(width: AppSpacing.xs),
                                    const Icon(HomeIcons.settings, size: 17),
                                  ],
                                ),
                              ),
                            ),
                          if (utilities.isNotEmpty) ...[
                            if (query.isEmpty || quick.isNotEmpty)
                              const SizedBox(height: AppSpacing.lg),
                            _MenuGroup(
                              title: tr('Quản lý & tiện ích', 'Manage & tools'),
                              entries: utilities,
                              onOpen: _open,
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MoreHeaderSearch extends StatelessWidget {
  const _MoreHeaderSearch({
    required this.controller,
    required this.focusNode,
    required this.onChanged,
    required this.onClear,
    required this.hasQuery,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;
  final bool hasQuery;

  @override
  Widget build(BuildContext context) => Semantics(
    label: tr(
      'Tìm chức năng, dịch vụ trên Prova',
      'Search Prova features and services',
    ),
    child: LayoutBuilder(
      builder: (context, constraints) => TextField(
        key: const Key('more-header-search'),
        controller: controller,
        focusNode: focusNode,
        textInputAction: TextInputAction.search,
        style: AppTypography.bodyMD.copyWith(color: AppColors.textPrimary),
        onChanged: onChanged,
        onSubmitted: (_) => focusNode.unfocus(),
        onTapOutside: (_) => focusNode.unfocus(),
        decoration: InputDecoration(
          hintText: constraints.maxWidth < 190
              ? tr('Tìm…', 'Search…')
              : tr('Tìm chức năng', 'Search features'),
          hintStyle: AppTypography.bodyMD,
          filled: true,
          fillColor: AppColors.surfaceSecondary,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.sm,
            vertical: AppSpacing.sm,
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: AppRadius.input,
            borderSide: BorderSide(color: AppColors.borderSoft),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: AppRadius.input,
            borderSide: const BorderSide(color: AppColors.primary),
          ),
          prefixIcon: constraints.maxWidth < 190
              ? null
              : const Icon(HomeIcons.search, size: 18),
          prefixIconConstraints: const BoxConstraints(
            minWidth: 32,
            minHeight: 44,
          ),
          suffixIconConstraints: const BoxConstraints(
            minWidth: 44,
            minHeight: 44,
          ),
          suffixIcon: IconButton(
            tooltip: hasQuery
                ? tr('Xóa tìm kiếm', 'Clear search')
                : tr('Đóng tìm kiếm', 'Close search'),
            onPressed: onClear,
            icon: const Icon(HomeIcons.x, size: 18),
          ),
        ),
      ),
    ),
  );
}

class _MenuGroup extends StatelessWidget {
  const _MenuGroup({
    required this.title,
    required this.entries,
    required this.onOpen,
    this.action,
  });

  final String title;
  final List<MoreMenuEntry> entries;
  final ValueChanged<MoreMenuEntry> onOpen;
  final Widget? action;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: AppRadius.cardLG,
      boxShadow: AppShadows.card,
    ),
    child: Material(
      color: AppColors.surface.withValues(alpha: 0.94),
      borderRadius: AppRadius.cardLG,
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
                  child: Semantics(
                    header: true,
                    child: AppText.headingMD(title, weight: FontWeight.w700),
                  ),
                ),
                if (action != null) action!,
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            if (entries.isEmpty)
              Padding(
                padding: const EdgeInsets.all(AppSpacing.sm),
                child: AppText.body(
                  tr(
                    'Chọn Tùy chỉnh để thêm mục truy cập nhanh.',
                    'Tap Customize to add quick-access items.',
                  ),
                ),
              )
            else
              LayoutBuilder(
                builder: (context, constraints) {
                  final scale = MediaQuery.textScalerOf(context).scale(1);
                  final columns =
                      ((constraints.maxWidth + AppSpacing.sm) /
                              (80 * scale + AppSpacing.sm))
                          .floor()
                          .clamp(1, 3);
                  return Table(
                    defaultVerticalAlignment: TableCellVerticalAlignment.top,
                    children: [
                      for (
                        var start = 0;
                        start < entries.length;
                        start += columns
                      )
                        TableRow(
                          children: [
                            for (var column = 0; column < columns; column++)
                              if (start + column < entries.length)
                                _MenuTile(
                                  entry: entries[start + column],
                                  onTap: () => onOpen(entries[start + column]),
                                )
                              else
                                const SizedBox.shrink(),
                          ],
                        ),
                    ],
                  );
                },
              ),
          ],
        ),
      ),
    ),
  );
}

class _MenuTile extends StatelessWidget {
  const _MenuTile({required this.entry, required this.onTap});
  final MoreMenuEntry entry;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    key: ValueKey('more-${entry.id}'),
    onTap: onTap,
    borderRadius: AppRadius.cardSM,
    child: ConstrainedBox(
      constraints: const BoxConstraints(minWidth: 44, minHeight: 104),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.xs,
          vertical: AppSpacing.sm,
        ),
        child: Column(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: entry.color.withValues(alpha: 0.09),
                borderRadius: AppRadius.cardMD,
              ),
              child: Icon(entry.icon, size: 25, color: entry.color),
            ),
            const SizedBox(height: AppSpacing.sm),
            AppText.bodySM(
              entry.title,
              color: AppColors.textPrimary,
              weight: FontWeight.w600,
              align: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.xs),
            AppText.bodySM(entry.subtitle, align: TextAlign.center),
          ],
        ),
      ),
    ),
  );
}
