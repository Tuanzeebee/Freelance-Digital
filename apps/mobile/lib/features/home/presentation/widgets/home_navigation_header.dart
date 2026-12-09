import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../core/utils/responsive.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../../marketplace/data/marketplace_preview.dart';
import 'home_app_bar.dart';
import 'home_icons.dart';
import '../../../../core/config/app_prefs.dart';

/// Shared logo and actions, with the glass style preserved for Home.
class HomeNavigationHeader extends StatefulWidget {
  const HomeNavigationHeader({
    super.key,
    required this.inbox,
    this.tourTargets = false,
    this.plain = false,
    this.inlineSearch,
    this.onSearch,
  });

  final InboxPreview inbox;
  final bool tourTargets;
  final bool plain;
  final Widget? inlineSearch;
  final VoidCallback? onSearch;

  @override
  State<HomeNavigationHeader> createState() => _HomeNavigationHeaderState();
}

class _HomeNavigationHeaderState extends State<HomeNavigationHeader> {
  final _search = TextEditingController();

  static List<(String, AssetKind)> get _categories => [
    (tr('Mã nguồn', 'Source code'), AssetKind.sourceCode),
    ('Template', AssetKind.templateWeb),
    (tr('Ứng dụng', 'Apps'), AssetKind.mobileApp),
    ('Workflow', AssetKind.workflow),
  ];

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _openSearch() async {
    final location = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) {
        void submit([AssetKind? kind]) => Navigator.pop(
          sheetContext,
          RouteNames.marketplacePath(query: _search.text, type: kind?.api),
        );
        return SafeArea(
          top: false,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(
              20,
              0,
              20,
              20 + MediaQuery.viewInsetsOf(sheetContext).bottom,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  tr('Tìm tài sản số', 'Search digital assets'),
                  style: AppTypography.headingMD,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _search,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => submit(),
                  decoration: InputDecoration(
                    hintText: tr(
                      'Tìm mã nguồn, template, ứng dụng…',
                      'Search source code, templates, apps…',
                    ),
                    prefixIcon: const Icon(HomeIcons.search),
                    suffixIcon: IconButton(
                      tooltip: tr(
                        'Tìm trong Marketplace',
                        'Search the Marketplace',
                      ),
                      onPressed: submit,
                      icon: const Icon(HomeIcons.arrowRight),
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 7,
                  children: [
                    for (final (label, kind) in _categories)
                      ActionChip(
                        label: Text(label),
                        onPressed: () => submit(kind),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
    if (mounted && location != null) context.push(location);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.inbox,
    builder: (context, _) => HomeAppBar(
      tourTargets: widget.tourTargets,
      plain: widget.plain,
      inlineSearch: widget.inlineSearch,
      hasUnreadNotifications: widget.inbox.unreadNotifications > 0,
      onOpenNotifications: () => context.push(RouteNames.notifications),
      onSearch: widget.onSearch ?? _openSearch,
      onOpenOrders: () => context.push(RouteNames.orders),
      onOpenMenu: () {
        // Nested feature Scaffolds do not own the shell's end drawer.
        context.findRootAncestorStateOfType<ScaffoldState>()?.openEndDrawer();
      },
    ),
  );
}

/// Feature header; the plain variant uses a white, softly rounded surface.
class ProvaTabAppBar extends StatelessWidget implements PreferredSizeWidget {
  const ProvaTabAppBar({super.key, required this.inbox})
    : plain = false,
      inlineSearch = null,
      onSearch = null;

  const ProvaTabAppBar.plain({
    super.key,
    required this.inbox,
    this.inlineSearch,
    this.onSearch,
  }) : plain = true;

  final InboxPreview inbox;
  final bool plain;
  final Widget? inlineSearch;
  final VoidCallback? onSearch;

  @override
  Size get preferredSize => Size.fromHeight(plain ? 72 : 60);

  @override
  Widget build(BuildContext context) {
    if (plain) {
      const radius = BorderRadius.vertical(
        bottom: Radius.circular(AppRadius.xxl),
      );
      return AnnotatedRegion<SystemUiOverlayStyle>(
        value: AppColors.statusBarStyle.copyWith(
          statusBarColor: Colors.transparent,
          systemNavigationBarColor: AppColors.surface,
          systemNavigationBarIconBrightness: Brightness.dark,
        ),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: radius,
            boxShadow: AppShadows.card,
          ),
          child: Material(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: radius,
            clipBehavior: Clip.antiAlias,
            child: SizedBox(
              height: preferredSize.height + MediaQuery.paddingOf(context).top,
              child: SafeArea(
                bottom: false,
                child: ResponsiveCenter(
                  child: HomeNavigationHeader(
                    inbox: inbox,
                    plain: true,
                    inlineSearch: inlineSearch,
                    onSearch: onSearch,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }
    return SizedBox(
      height: preferredSize.height + MediaQuery.paddingOf(context).top,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.asset(
            'assets/images/home/background.png',
            fit: BoxFit.cover,
            alignment: Alignment.topCenter,
            excludeFromSemantics: true,
          ),
          SafeArea(
            bottom: false,
            child: ResponsiveCenter(child: HomeNavigationHeader(inbox: inbox)),
          ),
        ],
      ),
    );
  }
}
