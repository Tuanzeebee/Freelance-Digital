import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../home/presentation/widgets/home_icons.dart';
import '../../data/job_applications_preview.dart';
import '../../data/job_preview.dart';

extension ApplicationAppearance on JobApplicationStatus {
  IconData get icon => switch (this) {
    JobApplicationStatus.review => HomeIcons.clock,
    JobApplicationStatus.interview => HomeIcons.video,
    JobApplicationStatus.offer => HomeIcons.circleCheck,
    JobApplicationStatus.rejected => HomeIcons.circleX,
  };

  Color get ink => switch (this) {
    JobApplicationStatus.review => AppColors.primary,
    JobApplicationStatus.interview ||
    JobApplicationStatus.offer => Color.alphaBlend(
      AppColors.gradientDarkStart.withValues(alpha: .40),
      AppColors.success,
    ),
    JobApplicationStatus.rejected => Color.alphaBlend(
      AppColors.gradientDarkStart.withValues(alpha: .28),
      AppColors.error,
    ),
  };

  Color get tint => switch (this) {
    JobApplicationStatus.review => AppColors.primary.withValues(alpha: .08),
    JobApplicationStatus.interview ||
    JobApplicationStatus.offer => AppColors.verifiedBg,
    JobApplicationStatus.rejected => AppColors.error.withValues(alpha: .10),
  };
}

class JobApplicationCard extends StatelessWidget {
  const JobApplicationCard({
    super.key,
    required this.application,
    required this.onView,
    this.onWithdraw,
  });

  final PreviewJobApplication application;
  final VoidCallback onView;
  final VoidCallback? onWithdraw;

  @override
  Widget build(BuildContext context) {
    final job = application.job;
    final status = application.status;
    final withdraw = onWithdraw;
    final identity = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _EmployerMark(job),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AppText(
                job.title.replaceAll('\n', ' '),
                style: AppTypography.sized(12, base: AppTypography.headingMD),
                weight: FontWeight.w800,
              ),
              const SizedBox(height: 2),
              AppText(
                job.company,
                style: AppTypography.sized(11, base: AppTypography.bodySM),
              ),
            ],
          ),
        ),
      ],
    );
    final statusBlock = Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            color: status.tint,
            borderRadius: AppRadius.chip,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
            child: _IconLabel(status.icon, status.label, color: status.ink),
          ),
        ),
        const SizedBox(height: 3),
        AppText(
          'Ứng tuyển: ${_elapsed(application.appliedAt)}',
          style: AppTypography.sized(11, base: AppTypography.bodySM),
          align: TextAlign.end,
        ),
      ],
    );
    final detail = OutlinedButton.icon(
      onPressed: onView,
      icon: const Icon(HomeIcons.eye, size: 16),
      label: const Text('Xem chi tiết'),
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.primary,
        minimumSize: const Size(44, 31),
        visualDensity: const VisualDensity(vertical: -1),
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 6),
        textStyle: AppTypography.labelMD,
        side: const BorderSide(color: AppColors.primary),
        shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
      ),
    );
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 10, 10, 2),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.cardMD,
        border: Border.all(color: AppColors.primary.withValues(alpha: .09)),
        boxShadow: AppShadows.card,
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final scale = MediaQuery.textScalerOf(context).scale(1);
          final compact = constraints.maxWidth < 305 || scale > 1.25;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (compact) ...[
                identity,
                const SizedBox(height: 5),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: statusBlock,
                ),
              ] else
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: identity),
                    const SizedBox(width: 5),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 116),
                      child: statusBlock,
                    ),
                  ],
                ),
              const SizedBox(height: 5),
              JobApplicationMetadata(job: job),
              const SizedBox(height: 5),
              JobApplicationTags(skills: job.skills),
              const SizedBox(height: 2),
              if (withdraw == null)
                detail
              else
                Row(
                  children: [
                    Expanded(child: detail),
                    const SizedBox(width: 7),
                    Expanded(
                      child: TextButton.icon(
                        onPressed: withdraw,
                        icon: const Icon(HomeIcons.x, size: 16),
                        label: const Text('Hủy ứng tuyển'),
                        style: TextButton.styleFrom(
                          backgroundColor: JobApplicationStatus.rejected.tint,
                          foregroundColor: JobApplicationStatus.rejected.ink,
                          minimumSize: const Size(44, 31),
                          visualDensity: const VisualDensity(vertical: -1),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 7,
                            vertical: 6,
                          ),
                          textStyle: AppTypography.labelMD,
                          shape: RoundedRectangleBorder(
                            borderRadius: AppRadius.cardSM,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
            ],
          );
        },
      ),
    );
  }

  String _elapsed(DateTime date) {
    final days = DateTime.now().difference(date).inDays;
    if (days >= 7) return '${days ~/ 7} tuần trước';
    if (days > 0) return '$days ngày trước';
    return 'Hôm nay';
  }
}

class _EmployerMark extends StatelessWidget {
  const _EmployerMark(this.job);

  final JobPreview job;

  @override
  Widget build(BuildContext context) {
    final (icon, color) = switch (job.company) {
      'BlockWave Labs' => (HomeIcons.waves, AppColors.walletNavy),
      'MetaPlay' => (HomeIcons.gamepad, AppColors.aiAccent),
      'DeFiHub' => (HomeIcons.layers, AppColors.warning),
      _ => (HomeIcons.briefcase, AppColors.brandCobaltDeep),
    };
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardSM,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color.alphaBlend(AppColors.surface.withValues(alpha: .20), color),
            color,
          ],
        ),
      ),
      child: SizedBox.square(
        dimension: 38,
        child: Center(child: Icon(icon, size: 23, color: AppColors.textOnDark)),
      ),
    );
  }
}

class JobApplicationMetadata extends StatelessWidget {
  const JobApplicationMetadata({super.key, required this.job});

  final JobPreview job;

  @override
  Widget build(BuildContext context) {
    final fields = [
      _IconLabel(HomeIcons.tag, job.budget),
      _IconLabel(HomeIcons.calendar, job.duration),
      _IconLabel(
        job.category == 'UI/UX' ? HomeIcons.palette : HomeIcons.layers,
        job.category,
      ),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth < 305 ||
            MediaQuery.textScalerOf(context).scale(1) > 1.25) {
          return Wrap(spacing: 12, runSpacing: 6, children: fields);
        }
        return Row(
          children: [
            Expanded(flex: 4, child: fields[0]),
            for (final field in fields.skip(1))
              Expanded(
                flex: 3,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    border: BorderDirectional(
                      start: BorderSide(
                        color: AppColors.primary.withValues(alpha: .18),
                      ),
                    ),
                  ),
                  child: Center(child: field),
                ),
              ),
          ],
        );
      },
    );
  }
}

class JobApplicationTags extends StatelessWidget {
  const JobApplicationTags({super.key, required this.skills});

  final List<String> skills;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 5,
    runSpacing: 4,
    children: [
      for (final skill in skills)
        DecoratedBox(
          decoration: BoxDecoration(
            color: AppColors.primary.withValues(alpha: .075),
            borderRadius: AppRadius.chip,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
            child: AppText.labelSM(skill, color: AppColors.primary),
          ),
        ),
    ],
  );
}

class _IconLabel extends StatelessWidget {
  const _IconLabel(this.icon, this.label, {this.color = AppColors.textPrimary});

  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, color: color, size: 13),
      const SizedBox(width: 4),
      Flexible(child: AppText.labelSM(label, color: color)),
    ],
  );
}
