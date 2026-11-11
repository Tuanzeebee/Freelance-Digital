import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_shadows.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../account_settings/presentation/widgets/prova_settings_widgets.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../home/presentation/widgets/home_navigation_header.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../orders/data/orders_preview.dart';
import 'widgets/more_menu.dart';

/// Function directory. Custom shortcuts stay on this device for this session.
class MoreScreen extends StatefulWidget {
  const MoreScreen({super.key, required this.inbox, required this.orders});

  final InboxPreview inbox;
  final OrdersPreview orders;

  @override
  State<MoreScreen> createState() => _MoreScreenState();
}

class _MoreScreenState extends State<MoreScreen> {
  final _search = TextEditingController();
  final _quickIds = quickMenu.map((entry) => entry.id).toSet();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _clearSearch() {
    _search.clear();
    setState(() => _query = '');
  }

  Future<void> _customize() async {
    final draft = {..._quickIds};
    final selected = await showProvaSettingsSheet<Set<String>>(
      context,
      title: 'Tùy chỉnh truy cập nhanh',
      content: (sheetContext) => StatefulBuilder(
        builder: (_, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const AppText.bodySM(
                'Chọn các mục muốn hiển thị. Lựa chọn áp dụng trong phiên này.'),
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
              child: const Text('Khôi phục mặc định'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(sheetContext, draft),
              child: const Text('Lưu thay đổi'),
            ),
          ],
        ),
      ),
    );
    if (mounted && selected != null) {
      setState(() => _quickIds
        ..clear()
        ..addAll(selected));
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
      case 'disputes':
        _showDisputes();
    }
  }

  void _showHelp() => showProvaSettingsSheet<void>(
        context,
        title: 'Trung tâm trợ giúp',
        content: (sheetContext) => Column(children: [
          for (final (label, description, path) in [
            (
              'Hướng dẫn mua tài sản số',
              'Xem sản phẩm, tạo đơn và thanh toán.',
              RouteNames.marketplace
            ),
            (
              'Thuê Freelancer',
              'Đăng Job và nhận đề xuất phù hợp.',
              RouteNames.jobCreate
            ),
            (
              'Bảo mật tài khoản',
              'Xem các lựa chọn bảo vệ tài khoản.',
              RouteNames.settings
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
        ]),
      );

  void _showDisputes() => showProvaSettingsSheet<void>(
        context,
        title: 'Tranh chấp',
        content: (sheetContext) => ListenableBuilder(
          listenable: widget.orders,
          builder: (_, __) {
            final disputes = [
              for (final role in OrderRole.values)
                ...widget.orders
                    .mine(role)
                    .where((order) => order.status == OrderStatus.disputed),
            ];
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (disputes.isEmpty)
                  const AppText.body('Bạn chưa có đơn hàng đang khiếu nại.'),
                for (final order in disputes)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: AppText.body(order.code,
                        color: AppColors.textPrimary, weight: FontWeight.w600),
                    subtitle: AppText.bodySM(order.asset.title),
                    trailing: const Icon(HomeIcons.chevronRight, size: 18),
                    onTap: () {
                      Navigator.pop(sheetContext);
                      context.push(RouteNames.orderDetailPath(order.id));
                    },
                  ),
              ],
            );
          },
        ),
      );

  @override
  Widget build(BuildContext context) {
    final query = _searchable(_query.trim());
    bool matches(MoreMenuEntry entry) =>
        _searchable('${entry.title} ${entry.subtitle}').contains(query);
    final quick = quickMenu
        .where((entry) =>
            query.isEmpty ? _quickIds.contains(entry.id) : matches(entry))
        .toList();
    final utilities = utilityMenu.where(matches).toList();
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: Brightness.light,
          statusBarBrightness: Brightness.dark,
          systemNavigationBarColor: AppColors.surface),
      child: Scaffold(
        appBar: ProvaTabAppBar(inbox: widget.inbox),
        backgroundColor: AppColors.surfaceSecondary,
        body: Stack(fit: StackFit.expand, children: [
          Opacity(
            opacity: 0.12,
            child: Image.asset('assets/images/home/background.png',
                fit: BoxFit.cover, excludeFromSemantics: true),
          ),
          SafeArea(
            top: false,
            bottom: false,
            child: SingleChildScrollView(
              key: const PageStorageKey('more-scroll'),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.only(
                  top: AppSpacing.md, bottom: AppSpacing.xxl),
              child: ResponsiveCenter(
                child: Padding(
                  padding:
                      const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      TextField(
                        controller: _search,
                        style: AppTypography.bodyMD
                            .copyWith(color: AppColors.textPrimary),
                        onChanged: (value) => setState(() => _query = value),
                        decoration: InputDecoration(
                          hintText: 'Tìm chức năng, dịch vụ trên Prova',
                          hintStyle: AppTypography.bodyMD,
                          filled: true,
                          fillColor: AppColors.surface.withValues(alpha: 0.92),
                          contentPadding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.lg,
                              vertical: AppSpacing.md),
                          enabledBorder: OutlineInputBorder(
                              borderRadius: AppRadius.cardMD,
                              borderSide: BorderSide(
                                  color: AppColors.primary
                                      .withValues(alpha: 0.12))),
                          focusedBorder: OutlineInputBorder(
                              borderRadius: AppRadius.cardMD,
                              borderSide:
                                  const BorderSide(color: AppColors.primary)),
                          prefixIcon: const Icon(HomeIcons.search, size: 21),
                          suffixIcon: _query.isEmpty
                              ? null
                              : IconButton(
                                  tooltip: 'Xóa tìm kiếm',
                                  onPressed: _clearSearch,
                                  icon: const Icon(HomeIcons.x, size: 18),
                                ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      if (query.isNotEmpty &&
                          quick.isEmpty &&
                          utilities.isEmpty)
                        const Padding(
                          padding:
                              EdgeInsets.symmetric(vertical: AppSpacing.x3l),
                          child: Column(children: [
                            Icon(HomeIcons.search,
                                color: AppColors.textSecondary, size: 32),
                            SizedBox(height: AppSpacing.md),
                            AppText.headingMD('Không tìm thấy chức năng'),
                            SizedBox(height: AppSpacing.sm),
                            AppText.body('Thử tên chức năng hoặc từ khóa khác.',
                                align: TextAlign.center),
                          ]),
                        ),
                      if (query.isEmpty || quick.isNotEmpty)
                        _MenuGroup(
                          title: 'Truy cập nhanh',
                          entries: quick,
                          onOpen: _open,
                          action: TextButton(
                            onPressed: _customize,
                            child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text('Tùy chỉnh'),
                                  SizedBox(width: AppSpacing.xs),
                                  Icon(HomeIcons.settings, size: 17),
                                ]),
                          ),
                        ),
                      if (utilities.isNotEmpty) ...[
                        if (query.isEmpty || quick.isNotEmpty)
                          const SizedBox(height: AppSpacing.lg),
                        _MenuGroup(
                            title: 'Quản lý & tiện ích',
                            entries: utilities,
                            onOpen: _open),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}

class _MenuGroup extends StatelessWidget {
  const _MenuGroup(
      {required this.title,
      required this.entries,
      required this.onOpen,
      this.action});

  final String title;
  final List<MoreMenuEntry> entries;
  final ValueChanged<MoreMenuEntry> onOpen;
  final Widget? action;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
            borderRadius: AppRadius.cardLG, boxShadow: AppShadows.card),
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
                            padding: const EdgeInsets.symmetric(
                                vertical: AppSpacing.sm),
                            child: Semantics(
                                header: true,
                                child: AppText.headingMD(title,
                                    weight: FontWeight.w700))),
                        if (action != null) action!,
                      ]),
                  const SizedBox(height: AppSpacing.sm),
                  if (entries.isEmpty)
                    const Padding(
                        padding: EdgeInsets.all(AppSpacing.sm),
                        child: AppText.body(
                            'Chọn Tùy chỉnh để thêm mục truy cập nhanh.'))
                  else
                    LayoutBuilder(builder: (context, constraints) {
                      final scale = MediaQuery.textScalerOf(context).scale(1);
                      final columns = ((constraints.maxWidth + AppSpacing.sm) /
                              (80 * scale + AppSpacing.sm))
                          .floor()
                          .clamp(1, 3);
                      return Table(
                        defaultVerticalAlignment:
                            TableCellVerticalAlignment.top,
                        children: [
                          for (var start = 0;
                              start < entries.length;
                              start += columns)
                            TableRow(children: [
                              for (var column = 0; column < columns; column++)
                                if (start + column < entries.length)
                                  _MenuTile(
                                      entry: entries[start + column],
                                      onTap: () =>
                                          onOpen(entries[start + column]))
                                else
                                  const SizedBox.shrink(),
                            ]),
                        ],
                      );
                    }),
                ]),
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
                horizontal: AppSpacing.xs, vertical: AppSpacing.sm),
            child: Column(children: [
              Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                      color: entry.color.withValues(alpha: 0.09),
                      borderRadius: AppRadius.cardMD),
                  child: Icon(entry.icon, size: 25, color: entry.color)),
              const SizedBox(height: AppSpacing.sm),
              AppText.bodySM(entry.title,
                  color: AppColors.textPrimary,
                  weight: FontWeight.w600,
                  align: TextAlign.center),
              const SizedBox(height: AppSpacing.xs),
              AppText.bodySM(entry.subtitle, align: TextAlign.center),
            ]),
          ),
        ),
      );
}

String _searchable(String text) {
  var value = text.toLowerCase();
  const accents = [
    'àáảãạăằắẳẵặâầấẩẫậ',
    'èéẻẽẹêềếểễệ',
    'ìíỉĩị',
    'òóỏõọôồốổỗộơờớởỡợ',
    'ùúủũụưừứửữự',
    'ỳýỷỹỵ',
    'đ'
  ];
  const letters = ['a', 'e', 'i', 'o', 'u', 'y', 'd'];
  for (var i = 0; i < accents.length; i++) {
    value = value.replaceAll(RegExp('[${accents[i]}]'), letters[i]);
  }
  return value;
}
