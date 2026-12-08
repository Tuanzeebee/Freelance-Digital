import 'package:flutter/material.dart';

import '../../core/config/theme/app_colors.dart';
import '../../core/config/theme/app_spacing.dart';
import '../../core/config/theme/app_typography.dart';
import '../../core/network/api_exception.dart';
import 'app_text.dart';
import '../../core/config/app_prefs.dart';

/// `GET /me/jobs/limit` and `/me/assets/limit`; [limit] null means no limit.
class ProjectLimit {
  const ProjectLimit({required this.active, this.limit});

  factory ProjectLimit.fromApi(Object? data) {
    final m = (data! as Map).cast<String, Object?>();
    return ProjectLimit(
      active: (m['active'] as num?)?.toInt() ?? 0,
      limit: (m['limit'] as num?)?.toInt(),
    );
  }

  final int active;
  final int? limit;

  bool get reached => limit != null && active >= limit!;
}

/// `3/7 job đang mở`, with what to do once the limit is reached. No upgrade
/// offer: plans are bought on the web (ADR-055).
class ProjectLimitLine extends StatelessWidget {
  const ProjectLimitLine({
    super.key,
    required this.limit,
    required this.noun,
    required this.whenFull,
  });

  final ProjectLimit limit;
  final String noun;
  final String whenFull;

  @override
  Widget build(BuildContext context) {
    final max = limit.limit;
    final color = limit.reached ? AppColors.warning : AppColors.textSecondary;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AppText.label(
            max == null
                ? tr(
                    '${limit.active} $noun, không giới hạn',
                    '${limit.active} $noun, no limit',
                  )
                : '${limit.active}/$max $noun',
            color: color,
          ),
          if (limit.reached) AppText.bodySM(whenFull, color: color),
        ],
      ),
    );
  }
}

/// True when [error] was the plan limit and the sheet explained it.
bool showProjectLimitSheet(BuildContext context, Object error) {
  if (error is! ApiException || error.code != 'PROJECT_LIMIT_REACHED') {
    return false;
  }
  showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (sheet) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.xl,
          0,
          AppSpacing.xl,
          AppSpacing.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              tr('Đã đạt hạn mức', 'Limit reached'),
              style: AppTypography.headingLG,
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(error.message, style: AppTypography.bodyMD),
            const SizedBox(height: AppSpacing.lg),
            FilledButton(
              onPressed: () => Navigator.pop(sheet),
              child: Text(tr('Đã hiểu', 'Got it')),
            ),
          ],
        ),
      ),
    ),
  );
  return true;
}
