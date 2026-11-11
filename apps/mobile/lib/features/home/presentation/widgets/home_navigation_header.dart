import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../core/utils/responsive.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../../marketplace/data/marketplace_preview.dart';
import 'home_app_bar.dart';
import 'home_icons.dart';

/// Shared logo and actions for Home, Explore and the Wallet branch.
class HomeNavigationHeader extends StatefulWidget {
  const HomeNavigationHeader({
    super.key,
    required this.inbox,
    this.tourTargets = false,
  });

  final InboxPreview inbox;
  final bool tourTargets;

  @override
  State<HomeNavigationHeader> createState() => _HomeNavigationHeaderState();
}

class _HomeNavigationHeaderState extends State<HomeNavigationHeader> {
  final _search = TextEditingController();

  static const _categories = [
    ('Mã nguồn', AssetKind.sourceCode),
    ('Template', AssetKind.templateWeb),
    ('Ứng dụng', AssetKind.mobileApp),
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
                20, 0, 20, 20 + MediaQuery.viewInsetsOf(sheetContext).bottom),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Tìm tài sản số', style: AppTypography.headingMD),
                const SizedBox(height: 12),
                TextField(
                  controller: _search,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => submit(),
                  decoration: InputDecoration(
                    hintText: 'Tìm mã nguồn, template, ứng dụng…',
                    prefixIcon: const Icon(HomeIcons.search),
                    suffixIcon: IconButton(
                      tooltip: 'Tìm trong Marketplace',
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
                          label: Text(label), onPressed: () => submit(kind)),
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
          hasUnreadNotifications: widget.inbox.unreadNotifications > 0,
          onOpenNotifications: () => context.push(RouteNames.notifications),
          onSearch: _openSearch,
          onOpenOrders: () => context.push(RouteNames.orders),
          onOpenMenu: () {
            // Nested feature Scaffolds do not own the shell's end drawer.
            context
                .findRootAncestorStateOfType<ScaffoldState>()
                ?.openEndDrawer();
          },
        ),
      );
}

/// Gives white glass actions the same blue backdrop on light feature pages.
class ProvaTabAppBar extends StatelessWidget implements PreferredSizeWidget {
  const ProvaTabAppBar({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  Size get preferredSize => const Size.fromHeight(60);

  @override
  Widget build(BuildContext context) => SizedBox(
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
              child: ResponsiveCenter(
                child: HomeNavigationHeader(inbox: inbox),
              ),
            ),
          ],
        ),
      );
}
