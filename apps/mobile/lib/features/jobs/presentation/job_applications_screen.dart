import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/prova_logo.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_applications_preview.dart';
import 'widgets/job_application_card.dart';

class JobApplicationsScreen extends StatefulWidget {
  const JobApplicationsScreen({
    super.key,
    required this.applications,
    required this.inbox,
  });

  final JobApplicationsPreview applications;
  final InboxPreview inbox;

  @override
  State<JobApplicationsScreen> createState() => _JobApplicationsScreenState();
}

class _JobApplicationsScreenState extends State<JobApplicationsScreen> {
  JobApplicationStatus? _filter;

  Future<void> _withdraw(PreviewJobApplication application) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hủy ứng tuyển?'),
        content: Text(
          'Hồ sơ của bạn sẽ được rút khỏi job ${application.job.title.replaceAll('\n', ' ')}.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Giữ ứng tuyển'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            style: TextButton.styleFrom(
              foregroundColor: JobApplicationStatus.rejected.ink,
            ),
            child: const Text('Xác nhận hủy'),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true) return;
    widget.applications.withdraw(application);
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Đã hủy ứng tuyển trong bản xem trước.')),
    );
  }

  void _viewDetails(PreviewJobApplication application) {
    final job = application.job;
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (_) => SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(
              AppSpacing.screenH, 0, AppSpacing.screenH, AppSpacing.xxl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AppText.headingMD(job.title.replaceAll('\n', ' ')),
              const SizedBox(height: 4),
              AppText.bodySM(job.company),
              const SizedBox(height: 12),
              JobApplicationMetadata(job: job),
              const SizedBox(height: 12),
              AppText.body(job.description),
              const SizedBox(height: 12),
              JobApplicationTags(skills: job.skills),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.dark,
        child: Scaffold(
          backgroundColor: AppColors.surfaceSecondary,
          body: Container(
            constraints: const BoxConstraints.expand(),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  AppColors.surface,
                  Color.alphaBlend(AppColors.primary.withValues(alpha: .045),
                      AppColors.surface),
                ],
              ),
            ),
            child: SafeArea(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(2, 2, 2, AppSpacing.lg),
                child: ResponsiveCenter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 5),
                        child: _Header(inbox: widget.inbox),
                      ),
                      const SizedBox(height: 7),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Semantics(
                              header: true,
                              child: const AppText.headingLG(
                                'Job đang ứng tuyển',
                                weight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 4),
                            const AppText.bodySM(
                              'Quản lý các job bạn đã ứng tuyển và theo dõi trạng thái.',
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      ListenableBuilder(
                        listenable: widget.applications,
                        builder: (context, _) {
                          final entries = widget.applications.entries;
                          final counts = {
                            for (final status in JobApplicationStatus.values)
                              status: entries
                                  .where((entry) => entry.status == status)
                                  .length,
                          };
                          final matches = entries.where((entry) =>
                              _filter == null || entry.status == _filter);
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              _Overview(counts: counts),
                              const SizedBox(height: 3),
                              SingleChildScrollView(
                                scrollDirection: Axis.horizontal,
                                child: Row(
                                  children: [
                                    _Filter(
                                      label: 'Tất cả (${entries.length})',
                                      selected: _filter == null,
                                      onTap: () =>
                                          setState(() => _filter = null),
                                    ),
                                    for (final status
                                        in JobApplicationStatus.values) ...[
                                      const SizedBox(width: 5),
                                      _Filter(
                                        label:
                                            '${status.label} (${counts[status]})',
                                        icon: status ==
                                                JobApplicationStatus.interview
                                            ? HomeIcons.calendar
                                            : status.icon,
                                        selected: _filter == status,
                                        onTap: () =>
                                            setState(() => _filter = status),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                              const SizedBox(height: 4),
                              if (matches.isEmpty)
                                Padding(
                                  padding: const EdgeInsets.all(AppSpacing.xl),
                                  child: AppText.body(
                                    _filter == null
                                        ? 'Bạn chưa ứng tuyển job nào.'
                                        : 'Chưa có job ở trạng thái này.',
                                    align: TextAlign.center,
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                              for (final entry in matches)
                                Padding(
                                  padding: const EdgeInsets.only(
                                      bottom: AppSpacing.sm),
                                  child: JobApplicationCard(
                                    key: ObjectKey(entry),
                                    application: entry,
                                    onView: () => _viewDetails(entry),
                                    onWithdraw: entry.status.canWithdraw
                                        ? () => _withdraw(entry)
                                        : null,
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      );
}

class _Header extends StatelessWidget {
  const _Header({required this.inbox});

  final InboxPreview inbox;

  @override
  Widget build(BuildContext context) => Row(
        children: [
          const Expanded(
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: ProvaWordmark(
                markSize: 27,
                textStyle: AppTypography.headingLG,
                vaColor: AppColors.textPrimary,
              ),
            ),
          ),
          ListenableBuilder(
            listenable: inbox,
            builder: (_, __) => Badge(
              isLabelVisible: inbox.unreadNotifications > 0,
              alignment: const Alignment(.75, -.8),
              backgroundColor: AppColors.error,
              child: _HeaderButton(
                tooltip: 'Thông báo',
                icon: HomeIcons.bell,
                onPressed: () => context.push(RouteNames.notifications),
              ),
            ),
          ),
          const SizedBox(width: 8),
          _HeaderButton(
            tooltip: 'Hồ sơ cá nhân',
            icon: HomeIcons.user,
            onPressed: () => context.go(RouteNames.profile),
          ),
        ],
      );
}

class _HeaderButton extends StatelessWidget {
  const _HeaderButton({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: tooltip,
        onPressed: onPressed,
        style: IconButton.styleFrom(
          fixedSize: const Size.square(44),
          alignment: Alignment.center,
          padding: EdgeInsets.zero,
          backgroundColor: AppColors.primary.withValues(alpha: .035),
          side: BorderSide(color: AppColors.primary.withValues(alpha: .08)),
          shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
        ),
        icon: Icon(icon, color: AppColors.textPrimary, size: 21),
      );
}

class _Overview extends StatelessWidget {
  const _Overview({required this.counts});

  final Map<JobApplicationStatus, int> counts;

  @override
  Widget build(BuildContext context) {
    final reviewing = counts[JobApplicationStatus.review]!;
    final interviewing = counts[JobApplicationStatus.interview]!;
    final metrics = [
      ('Đang xử lý', reviewing + interviewing, AppColors.primary),
      ('Phỏng vấn', interviewing, AppColors.brandCobaltDeep),
      (
        'Đề nghị',
        counts[JobApplicationStatus.offer]!,
        JobApplicationStatus.offer.ink
      ),
      (
        'Đã từ chối',
        counts[JobApplicationStatus.rejected]!,
        JobApplicationStatus.rejected.ink
      ),
    ];
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardSM,
        border: Border.all(color: AppColors.primary.withValues(alpha: .14)),
        gradient: LinearGradient(colors: [
          AppColors.surface.withValues(alpha: .58),
          AppColors.secondary.withValues(alpha: .18),
        ]),
      ),
      child: Stack(
        children: [
          PositionedDirectional(
            top: 3,
            end: 7,
            child: ExcludeSemantics(
              child: Transform.rotate(
                angle: -.22,
                child: Icon(HomeIcons.folderOpen,
                    size: 62, color: AppColors.primary.withValues(alpha: .065)),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(9),
            child: Row(
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: .09),
                    borderRadius: AppRadius.cardSM,
                  ),
                  child: const SizedBox.square(
                    dimension: 38,
                    child: Center(
                      child: Icon(HomeIcons.briefcase,
                          size: 19, color: AppColors.primary),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const AppText.label('Tổng quan ứng tuyển',
                          color: AppColors.textPrimary),
                      const SizedBox(height: 4),
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final compact = constraints.maxWidth < 252 ||
                              MediaQuery.textScalerOf(context).scale(1) > 1.25;
                          final width =
                              constraints.maxWidth / (compact ? 2 : 4);
                          return Wrap(
                            runSpacing: 8,
                            children: [
                              for (final (index, (label, value, color))
                                  in metrics.indexed)
                                SizedBox(
                                  width: width,
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      border: index % (compact ? 2 : 4) == 0
                                          ? null
                                          : BorderDirectional(
                                              start: BorderSide(
                                                  color: AppColors.primary
                                                      .withValues(alpha: .16)),
                                            ),
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsetsDirectional.only(
                                          start: 4),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          AppText.headingMD('$value',
                                              color: color,
                                              weight: FontWeight.w800),
                                          AppText.labelSM(label),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Filter extends StatelessWidget {
  const _Filter({
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => Semantics(
        selected: selected,
        child: TextButton(
          onPressed: onTap,
          style: TextButton.styleFrom(
            backgroundColor: selected
                ? AppColors.primary
                : AppColors.primary.withValues(alpha: .065),
            foregroundColor:
                selected ? AppColors.textOnDark : AppColors.textPrimary,
            minimumSize: const Size(44, 27),
            padding: const EdgeInsets.symmetric(horizontal: 6),
            textStyle: AppTypography.labelSM.copyWith(
              fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
              letterSpacing: 0,
            ),
            shape: const StadiumBorder(),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 12),
                const SizedBox(width: 3),
              ],
              Text(label),
            ],
          ),
        ),
      );
}
