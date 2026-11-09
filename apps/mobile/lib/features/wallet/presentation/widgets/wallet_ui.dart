import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../inbox/data/inbox_preview.dart';

class WalletFrame extends StatelessWidget {
  const WalletFrame({
    super.key,
    required this.inbox,
    required this.title,
    required this.subtitle,
    required this.children,
    this.showBack = false,
    this.trailing,
  });

  final InboxPreview inbox;
  final String title, subtitle;
  final List<Widget> children;
  final bool showBack;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: RefTokens.tonalBg,
        appBar: AppBar(
          automaticallyImplyLeading: false,
          centerTitle: false,
          titleSpacing: 18,
          toolbarHeight: 54,
          scrolledUnderElevation: 0,
          backgroundColor: RefTokens.tonalBg,
          title: const ProvaWordmark(
              markSize: 28, textStyle: AppTypography.headingLG),
          actions: [
            ListenableBuilder(
              listenable: inbox,
              builder: (_, __) => NotificationBell(
                hasUnread: inbox.unreadNotifications > 0,
                onTap: () => context.push(RouteNames.notifications),
              ),
            ),
            IconButton(
              tooltip: 'Hồ sơ cá nhân',
              onPressed: () => context.go(RouteNames.profile),
              icon: const CircleAvatar(
                radius: 15,
                backgroundImage: AssetImage('assets/images/profiles/minh.png'),
              ),
            ),
            const SizedBox(width: 6),
          ],
        ),
        body: SafeArea(
          top: false,
          bottom: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(10, 4, 10, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: EdgeInsets.fromLTRB(showBack ? 0 : 8, 0, 6, 14),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (showBack)
                            IconButton(
                              tooltip: 'Quay lại ví',
                              icon: const Icon(Icons.arrow_back_rounded,
                                  size: 20),
                              onPressed: () => context.canPop()
                                  ? context.pop()
                                  : context.go(RouteNames.wallet),
                            ),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Row(children: [
                                  Expanded(child: AppText.headingXL(title)),
                                  if (trailing != null) ...[
                                    const SizedBox(width: 6),
                                    trailing!,
                                  ],
                                ]),
                                const SizedBox(height: 4),
                                AppText.bodySM(subtitle,
                                    color: RefTokens.cardMeta),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    ...children,
                  ],
                ),
              ),
            ),
          ),
        ),
      );
}

class WalletPanel extends StatelessWidget {
  const WalletPanel(
      {super.key,
      required this.child,
      this.padding = const EdgeInsets.all(12)});
  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.cardMD,
          side: const BorderSide(color: RefTokens.cardBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: Padding(padding: padding, child: child),
      );
}

class WalletGlyph extends StatelessWidget {
  const WalletGlyph(this.icon, this.color, {super.key, this.size = 40});
  final IconData icon;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: color.withValues(alpha: .10),
          borderRadius: AppRadius.cardMD,
        ),
        child: Icon(icon, size: size * .55, color: color),
      );
}

class WalletTag extends StatelessWidget {
  const WalletTag(this.label, {super.key, this.color = RefTokens.blue});
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          color: color.withValues(alpha: .12),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          child: AppText.labelSM(label, color: color, align: TextAlign.center),
        ),
      );
}
