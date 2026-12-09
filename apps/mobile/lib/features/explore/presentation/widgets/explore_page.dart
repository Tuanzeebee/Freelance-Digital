import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/explore_background_theme.dart';
import '../../../../core/router/route_names.dart';
import '../../../../core/utils/responsive.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../home/presentation/widgets/home_icons.dart';
import '../../../home/presentation/widgets/home_navigation_header.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../../../core/config/app_prefs.dart';

class ExplorePage extends StatelessWidget {
  const ExplorePage({
    super.key,
    required this.inbox,
    required this.title,
    required this.children,
    this.subtitle,
    this.showBack = false,
    this.backTooltip,
  });

  final InboxPreview inbox;
  final String title;
  final String? backTooltip;
  final String? subtitle;
  final bool showBack;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: AppColors.statusBarStyle.copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: AppColors.surface,
      systemNavigationBarIconBrightness: Brightness.dark,
    ),
    child: Scaffold(
      appBar: ProvaTabAppBar.plain(inbox: inbox),
      backgroundColor: ExploreBackgroundTheme.of(context).top,
      body: ExploreBackground(
        child: SafeArea(
          top: false,
          bottom: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: context.responsive.contentMaxWidth,
              ),
              child: SingleChildScrollView(
                key: const Key('explore-scroll'),
                padding: const EdgeInsets.only(top: 16, bottom: 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: EdgeInsets.fromLTRB(
                        showBack ? 8 : 20,
                        0,
                        20,
                        12,
                      ),
                      child: Row(
                        children: [
                          if (showBack) ...[
                            IconButton(
                              tooltip:
                                  backTooltip ??
                                  tr('Về Khám phá', 'Back to Explore'),
                              onPressed: () {
                                if (context.canPop()) {
                                  context.pop();
                                } else {
                                  context.go(RouteNames.jobs);
                                }
                              },
                              icon: Icon(
                                HomeIcons.arrowLeft,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            const SizedBox(width: 4),
                          ],
                          Expanded(
                            child: Semantics(
                              header: true,
                              child: AppText.headingXL(title),
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (subtitle != null)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 0, 20, 22),
                        child: AppText.body(
                          subtitle!,
                          color: AppColors.exploreMuted,
                        ),
                      ),
                    ...children,
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class ExploreBackground extends StatelessWidget {
  const ExploreBackground({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final palette = ExploreBackgroundTheme.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [palette.top, palette.canvas, palette.bottom],
          stops: const [0, .49, 1],
        ),
      ),
      child: Stack(
        fit: StackFit.expand,
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: ExcludeSemantics(
                child: CustomPaint(painter: _ExploreWave(palette.ribbon)),
              ),
            ),
          ),
          child,
        ],
      ),
    );
  }
}

class _ExploreWave extends CustomPainter {
  const _ExploreWave(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 393, size.height / 654);
    canvas.drawPath(
      Path()
        ..moveTo(-80, 475)
        ..cubicTo(65, 420, 150, 297, 473, 275)
        ..lineTo(473, 360)
        ..cubicTo(197, 340, 57, 548, -80, 552)
        ..close(),
      Paint()..color = color.withValues(alpha: .20),
    );
    canvas.drawPath(
      Path()
        ..moveTo(-75, 508)
        ..cubicTo(68, 448, 178, 345, 473, 352)
        ..lineTo(473, 365)
        ..cubicTo(190, 358, 58, 472, -75, 523)
        ..close(),
      Paint()..color = color.withValues(alpha: .064),
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _ExploreWave oldDelegate) =>
      oldDelegate.color != color;
}

class ExploreSurface extends StatelessWidget {
  const ExploreSurface({super.key, required this.child, this.onTap});
  final Widget child;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).colorScheme.surface,
    shape: RoundedRectangleBorder(
      borderRadius: AppRadius.cardMD,
      side: BorderSide(color: AppColors.exploreBorder),
    ),
    clipBehavior: Clip.antiAlias,
    child: onTap == null ? child : InkWell(onTap: onTap, child: child),
  );
}

class ExploreSectionHeading extends StatelessWidget {
  const ExploreSectionHeading({
    super.key,
    required this.title,
    required this.onOpen,
    this.actionKey,
  });
  final String title;
  final VoidCallback onOpen;
  final Key? actionKey;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(AppSpacing.screenH, 0, 14, 0),
    child: Row(
      children: [
        Expanded(
          child: Semantics(header: true, child: AppText.headingMD(title)),
        ),
        const SizedBox(width: 8),
        TextButton(
          key: actionKey,
          onPressed: onOpen,
          style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
          child: AppText.label(
            tr('Xem tất cả', 'See all'),
            color: AppColors.primary,
            weight: FontWeight.w600,
          ),
        ),
      ],
    ),
  );
}
