import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_spacing.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/app_prefs.dart';

/// Calls [onNearEnd] when the vertical list below it comes close to its end,
/// also when the content is too short to scroll at all.
class LoadMoreScope extends StatelessWidget {
  const LoadMoreScope({
    super.key,
    required this.onNearEnd,
    required this.child,
  });

  final VoidCallback onNearEnd;
  final Widget child;

  static const _distance = 600.0;

  void _check(BuildContext? scrollable, ScrollMetrics metrics) {
    if (metrics.axis != Axis.vertical || metrics.extentAfter >= _distance) {
      return;
    }
    // Metrics can arrive during layout and describe content already replaced:
    // look again once the frame is done.
    final binding = WidgetsBinding.instance;
    binding.addPostFrameCallback((_) {
      if (scrollable == null || !scrollable.mounted) return;
      final position = Scrollable.maybeOf(scrollable)?.position;
      if (position != null &&
          position.hasContentDimensions &&
          position.extentAfter < _distance) {
        onNearEnd();
      }
    });
    binding.ensureVisualUpdate();
  }

  @override
  Widget build(BuildContext context) =>
      NotificationListener<ScrollMetricsNotification>(
        onNotification: (n) {
          _check(n.context, n.metrics);
          return false;
        },
        child: NotificationListener<ScrollUpdateNotification>(
          onNotification: (n) {
            _check(n.context, n.metrics);
            return false;
          },
          child: child,
        ),
      );
}

/// A resting placeholder for content on its way.
class LoadMoreBlock extends StatelessWidget {
  const LoadMoreBlock({super.key, required this.height});
  final double height;

  @override
  Widget build(BuildContext context) => Container(
    height: height,
    decoration: BoxDecoration(
      color: AppColors.borderSoft,
      borderRadius: AppRadius.cardMD,
    ),
  );
}

/// The end of a paged list: one skeleton row while the next page loads, or
/// `Tải thêm` after it failed. What is already on screen stays.
class LoadMoreFooter extends StatelessWidget {
  const LoadMoreFooter({
    super.key,
    required this.loading,
    required this.failed,
    required this.onRetry,
    required this.skeleton,
  });

  final bool loading;
  final bool failed;
  final VoidCallback onRetry;
  final Widget skeleton;

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return Padding(
        padding: const EdgeInsets.only(top: AppSpacing.md),
        child: Semantics(
          label: tr('Đang tải thêm', 'Loading more'),
          child: ExcludeSemantics(child: skeleton),
        ),
      );
    }
    if (!failed) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr(
              'Chưa tải được phần tiếp theo.',
              'Could not load the next part.',
            ),
            textAlign: TextAlign.center,
            style: AppTypography.bodySM,
          ),
          const SizedBox(height: AppSpacing.sm),
          OutlinedButton(
            onPressed: onRetry,
            child: Text(tr('Tải thêm', 'Load more')),
          ),
        ],
      ),
    );
  }
}
