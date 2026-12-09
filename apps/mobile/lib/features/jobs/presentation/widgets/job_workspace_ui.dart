import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../data/job_models.dart';
import 'jobs_ui.dart';
import '../../../../core/config/app_prefs.dart';

class JobWorkspaceFrame extends StatelessWidget {
  const JobWorkspaceFrame({
    super.key,
    required this.title,
    required this.children,
    this.inbox,
    this.subtitle,
    this.footer,
    this.backFallback = RouteNames.jobs,
  });

  /// Shows the bell and the profile button; null hides both.
  final InboxPreview? inbox;
  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Widget? footer;

  /// Where Back goes when there is nothing to pop (screen opened directly).
  final String backFallback;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppColors.surfaceSecondary,
    appBar: AppBar(
      backgroundColor: AppColors.surfaceSecondary,
      centerTitle: false,
      scrolledUnderElevation: 0,
      toolbarHeight: 54,
      leading: IconButton(
        tooltip: tr('Quay lại', 'Back'),
        icon: Icon(Icons.arrow_back_rounded, color: JobsStyle.ink),
        onPressed: () =>
            context.canPop() ? context.pop() : context.go(backFallback),
      ),
      titleSpacing: 4,
      title: ProvaWordmark(
        markSize: 24,
        textStyle: AppTypography.sized(23, base: AppTypography.headingLG),
      ),
      actions: [
        if (inbox case final inbox?) ...[
          ListenableBuilder(
            listenable: inbox,
            builder: (_, __) => NotificationBell(
              hasUnread: inbox.unreadNotifications > 0,
              onTap: () => context.push(RouteNames.notifications),
            ),
          ),
          IconButton(
            tooltip: tr('Hồ sơ cá nhân', 'Profile'),
            onPressed: () => context.go(RouteNames.profile),
            icon: const CircleAvatar(
              radius: 15,
              backgroundColor: AppColors.brandCobalt,
              foregroundColor: Colors.white,
              child: Text('P'),
            ),
          ),
          const SizedBox(width: 6),
        ],
      ],
    ),
    body: SafeArea(
      top: false,
      bottom: footer == null,
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(10, 5, 10, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: AppTypography.sized(
                          20,
                          base: AppTypography.headingXL,
                        ).copyWith(color: JobsStyle.ink),
                      ),
                      if (subtitle != null) ...[
                        const SizedBox(height: 3),
                        Text(subtitle!, style: workspaceText(12.5)),
                      ],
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
    bottomNavigationBar: footer == null
        ? null
        : ColoredBox(
            color: AppColors.surface,
            child: SafeArea(
              top: false,
              child: Align(
                heightFactor: 1,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
                    child: footer!,
                  ),
                ),
              ),
            ),
          ),
  );
}

TextStyle workspaceText(double size, {bool strong = false}) => JobsStyle.text(
  size,
  color: strong ? JobsStyle.ink : JobsStyle.muted,
  weight: strong ? FontWeight.w700 : FontWeight.w400,
);

class WorkspaceBadge extends StatelessWidget {
  const WorkspaceBadge(this.label, {super.key, this.neutral = false});
  final String label;
  final bool neutral;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: neutral
          ? JobsStyle.muted
          : AppColors.success.withValues(alpha: .13),
      borderRadius: BorderRadius.circular(24),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: Text(
        label,
        textAlign: TextAlign.center,
        style: JobsStyle.text(
          10,
          color: neutral
              ? Colors.white
              : AppColors.tone(
                  const Color(0xFF08734B),
                  const Color(0xFF34D399),
                ),
          weight: FontWeight.w600,
        ),
      ),
    ),
  );
}

class WorkspaceMeta extends StatelessWidget {
  const WorkspaceMeta(
    this.icon,
    this.label, {
    super.key,
    this.strong = false,
    this.size = 11,
  });
  final IconData icon;
  final String label;
  final bool strong;
  final double size;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, color: JobsStyle.muted, size: 14),
      const SizedBox(width: 5),
      Flexible(
        child: Text(label, style: workspaceText(size, strong: strong)),
      ),
    ],
  );
}

class WorkspaceTabs extends StatelessWidget {
  const WorkspaceTabs({
    super.key,
    required this.labels,
    required this.selected,
    required this.onSelected,
  });
  final List<String> labels;
  final int selected;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border(bottom: BorderSide(color: JobsStyle.line)),
    ),
    child: SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final (index, label) in labels.indexed)
            Semantics(
              selected: selected == index,
              child: InkWell(
                onTap: () => onSelected(index),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 44),
                  alignment: Alignment.center,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 7,
                  ),
                  decoration: BoxDecoration(
                    border: Border(
                      bottom: BorderSide(
                        width: 2,
                        color: selected == index
                            ? JobsStyle.blue
                            : Colors.transparent,
                      ),
                    ),
                  ),
                  child: Text(
                    label,
                    style: JobsStyle.text(
                      11,
                      color: selected == index
                          ? JobsStyle.blue
                          : JobsStyle.muted,
                      weight: selected == index
                          ? FontWeight.w700
                          : FontWeight.w500,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    ),
  );
}

String workspaceDate(DateTime date) =>
    '${date.day.toString().padLeft(2, '0')}/'
    '${date.month.toString().padLeft(2, '0')}/${date.year}';

/// One of my jobs: title, status, dates and the brief.
class ManagedJobSummary extends StatelessWidget {
  const ManagedJobSummary(this.view, {super.key, this.action, this.metrics});
  final JobView view;
  final Widget? action, metrics;

  @override
  Widget build(BuildContext context) {
    final job = view.job;
    final closedAt = job.closedAt;
    final posted = job.publishedAt ?? job.createdAt;
    final (icon, _) = jobVisual(job.category);
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: JobsStyle.tint,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: JobsStyle.blue, size: 21),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(job.title, style: workspaceText(13, strong: true)),
                    WorkspaceBadge(
                      job.status.label,
                      neutral: job.status == JobStatus.closed,
                    ),
                  ],
                ),
              ),
              if (action != null) action!,
            ],
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 10,
            runSpacing: 4,
            children: [
              WorkspaceMeta(Icons.public_outlined, jobKind(job), size: 10),
              if (posted != null)
                WorkspaceMeta(
                  Icons.event_outlined,
                  '${job.publishedAt == null ? tr('Tạo', 'Created') : tr('Đăng', 'Posted')} ${workspaceDate(posted)}',
                  size: 10,
                ),
              if (closedAt != null)
                WorkspaceMeta(
                  Icons.event_available_outlined,
                  tr(
                    'Đóng ${workspaceDate(closedAt)}',
                    'Closed ${workspaceDate(closedAt)}',
                  ),
                  size: 10,
                )
              else if (job.deadline.isNotEmpty)
                WorkspaceMeta(
                  Icons.event_busy_outlined,
                  tr(
                    'Hạn ${formatDeadline(job.deadline)}',
                    'Due ${formatDeadline(job.deadline)}',
                  ),
                  size: 10,
                ),
            ],
          ),
          const SizedBox(height: 7),
          Text(
            jobBlurb(view),
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
            style: workspaceText(12),
          ),
          if (metrics != null) ...[const SizedBox(height: 9), metrics!],
        ],
      ),
    );
  }
}
