import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../inbox/data/inbox_preview.dart';

const accountMedia = 'assets/images/account/';

class AccountSettingsFrame extends StatelessWidget {
  const AccountSettingsFrame({
    super.key,
    required this.inbox,
    required this.title,
    required this.description,
    required this.child,
    this.avatar = 'avatar-client',
    this.footer,
  });

  final InboxPreview inbox;
  final String title, description, avatar;
  final Widget child;
  final Widget? footer;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          leading: IconButton(
            tooltip: 'Quay lại',
            onPressed: () => context.canPop()
                ? context.pop()
                : context.go(RouteNames.profile),
            icon: const Icon(Icons.chevron_left_rounded),
          ),
          centerTitle: false,
          titleSpacing: 0,
          title: const ProvaWordmark(
              markSize: 29, textStyle: AppTypography.headingXL),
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
              icon: AccountAvatar(avatar, size: 36),
            ),
            const SizedBox(width: 6),
          ],
        ),
        body: SafeArea(
          top: false,
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 450),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(20, 6, 20, 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(title,
                              style: AppTypography.sized(22,
                                  base: AppTypography.headingXL)),
                          const SizedBox(height: 4),
                          Text(description,
                              style: AppTypography.sized(12,
                                  base: AppTypography.bodySM)),
                          const SizedBox(height: 14),
                          child,
                        ],
                      ),
                    ),
                  ),
                  if (footer != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
                      child: footer!,
                    ),
                ],
              ),
            ),
          ),
        ),
      );
}

class AccountAvatar extends StatelessWidget {
  const AccountAvatar(this.image, {super.key, this.size = 42});

  final String image;
  final double size;

  @override
  Widget build(BuildContext context) => ClipOval(
        child: Image.asset(
          '$accountMedia$image.png',
          width: size,
          height: size,
          fit: BoxFit.cover,
          excludeFromSemantics: true,
        ),
      );
}

class AccountAction extends StatelessWidget {
  const AccountAction(this.label, {super.key, required this.onPressed});

  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.brandCobaltDeep,
          minimumSize: const Size(44, 44),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
          textStyle: AppTypography.labelLG,
        ),
        child: Row(
          children: [
            const SizedBox(width: 18),
            Expanded(child: Text(label, textAlign: TextAlign.center)),
            const Icon(Icons.arrow_forward_rounded, size: 18),
          ],
        ),
      );
}

class AccountPanel extends StatelessWidget {
  const AccountPanel(
      {super.key, required this.child, this.tint = AppColors.surface});

  final Widget child;
  final Color tint;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(11),
        decoration: BoxDecoration(
          color: tint,
          border: Border.all(color: AppColors.borderSoft),
          borderRadius: AppRadius.cardSM,
        ),
        child: child,
      );
}

InputDecoration accountField({String? hint, Widget? prefixIcon}) =>
    InputDecoration(
      hintText: hint,
      prefixIcon: prefixIcon,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
      border: OutlineInputBorder(borderRadius: AppRadius.cardSM),
      enabledBorder: OutlineInputBorder(
        borderRadius: AppRadius.cardSM,
        borderSide: const BorderSide(color: AppColors.border),
      ),
    );

class AccountSteps extends StatelessWidget {
  const AccountSteps({super.key, required this.steps, required this.active});

  final List<(String, IconData)> steps;
  final int active;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) => Stack(
          children: [
            Positioned(
              top: 12,
              left: constraints.maxWidth / steps.length / 2,
              right: constraints.maxWidth / steps.length / 2,
              child: Row(
                children: [
                  for (var i = 1; i < steps.length; i++)
                    Expanded(
                      child: Container(
                        height: 2,
                        color:
                            i <= active ? AppColors.primary : AppColors.border,
                      ),
                    ),
                ],
              ),
            ),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final (index, step) in steps.indexed)
                  Expanded(
                    child: Semantics(
                      selected: index == active,
                      child: Column(
                        children: [
                          DecoratedBox(
                            decoration: BoxDecoration(
                              color: index <= active
                                  ? AppColors.primary
                                  : AppColors.textHint,
                              shape: BoxShape.circle,
                              border: Border.all(
                                  color: AppColors.surface, width: 2),
                            ),
                            child: SizedBox.square(
                              dimension: 26,
                              child: Center(
                                child: Text('${index + 1}',
                                    style: AppTypography.labelSM
                                        .copyWith(color: AppColors.textOnDark)),
                              ),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceSecondary,
                              border: Border.all(
                                  color: index <= active
                                      ? AppColors.brandCobaltLight
                                          .withValues(alpha: .3)
                                      : AppColors.border),
                              borderRadius: AppRadius.cardSM,
                            ),
                            child: Icon(step.$2,
                                size: 22,
                                color: index <= active
                                    ? AppColors.primary
                                    : AppColors.textSecondary),
                          ),
                          const SizedBox(height: 4),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 2),
                            child: Text(step.$1,
                                textAlign: TextAlign.center,
                                style: AppTypography.sized(10.5,
                                    base: AppTypography.bodySM)),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
      );
}
