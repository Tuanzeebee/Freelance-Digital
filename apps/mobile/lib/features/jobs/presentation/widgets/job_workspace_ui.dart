import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/router/route_names.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../inbox/data/inbox_preview.dart';
import '../../data/job_workspace_preview.dart';
import 'jobs_ui.dart';

class JobWorkspaceFrame extends StatelessWidget {
  const JobWorkspaceFrame({
    super.key,
    required this.inbox,
    required this.title,
    required this.children,
    this.subtitle,
    this.footer,
    this.showBack = false,
    this.freelancer = false,
  });

  final InboxPreview inbox;
  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Widget? footer;
  final bool showBack, freelancer;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: AppColors.surfaceSecondary,
        appBar: AppBar(
          backgroundColor: AppColors.surfaceSecondary,
          centerTitle: false,
          scrolledUnderElevation: 0,
          toolbarHeight: 54,
          leading: PopupMenuButton<String>(
            tooltip: 'Menu Job',
            icon: const Icon(Icons.menu_rounded, color: JobsStyle.ink),
            onSelected: (route) {
              if (GoRouterState.of(context).uri.path != route) {
                context.push(route);
              }
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: RouteNames.home, child: Text('Trang chủ')),
              PopupMenuItem(
                  value: RouteNames.jobManage, child: Text('Job đã đăng')),
              PopupMenuItem(
                  value: RouteNames.jobPricing, child: Text('AI gợi ý giá')),
              PopupMenuItem(
                  value: RouteNames.jobRecommendations,
                  child: Text('Job gợi ý')),
            ],
          ),
          titleSpacing: 4,
          title: ProvaWordmark(
            markSize: 24,
            textStyle: AppTypography.headingLG.copyWith(fontSize: 23),
          ),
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
              onPressed: () => context.push(RouteNames.profile),
              icon: freelancer
                  ? const JobAvatar('khoa', size: 30)
                  : const CircleAvatar(
                      radius: 15,
                      backgroundColor: AppColors.brandCobalt,
                      foregroundColor: Colors.white,
                      child: Text('P'),
                    ),
            ),
            const SizedBox(width: 6),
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
                          if (showBack)
                            TextButton.icon(
                              onPressed: () {
                                if (context.canPop()) {
                                  context.pop();
                                } else {
                                  context.go(RouteNames.jobManage);
                                }
                              },
                              style: TextButton.styleFrom(
                                padding: EdgeInsets.zero,
                                minimumSize: const Size(44, 44),
                                textStyle:
                                    workspaceText(context, 11, strong: true),
                              ),
                              icon: const Icon(Icons.chevron_left, size: 16),
                              label: const Text('Quay lại'),
                            ),
                          Text(title,
                              style: AppTypography.headingXL.copyWith(
                                color: JobsStyle.ink,
                                fontSize: 20,
                              )),
                          if (subtitle != null) ...[
                            const SizedBox(height: 3),
                            Text(subtitle!,
                                style: workspaceText(context, 12.5)),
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

TextStyle workspaceText(BuildContext context, double size,
        {bool strong = false}) =>
    JobsStyle.text(context, size,
        color: strong ? JobsStyle.ink : JobsStyle.muted,
        weight: strong ? FontWeight.w700 : FontWeight.w400);

class JobAvatar extends StatelessWidget {
  const JobAvatar(this.name, {super.key, this.size = 42});
  final String name;
  final double size;

  @override
  Widget build(BuildContext context) => ClipOval(
        child: Image.asset(
          'assets/images/jobs-workspace/$name.png',
          width: size,
          height: size,
          fit: BoxFit.cover,
          excludeFromSemantics: true,
        ),
      );
}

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
          child: Text(label,
              textAlign: TextAlign.center,
              style: JobsStyle.text(context, 10,
                  color: neutral ? Colors.white : const Color(0xFF08734B),
                  weight: FontWeight.w600)),
        ),
      );
}

class WorkspaceMeta extends StatelessWidget {
  const WorkspaceMeta(this.icon, this.label,
      {super.key, this.strong = false, this.size = 11});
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
              child: Text(label,
                  style: workspaceText(context, size, strong: strong))),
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
        decoration: const BoxDecoration(
          border: Border(bottom: BorderSide(color: JobsStyle.line)),
        ),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            for (final (index, label) in labels.indexed)
              Semantics(
                selected: selected == index,
                child: InkWell(
                  onTap: () => onSelected(index),
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 44),
                    alignment: Alignment.center,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                    decoration: BoxDecoration(
                      border: Border(
                          bottom: BorderSide(
                        width: 2,
                        color: selected == index
                            ? JobsStyle.blue
                            : Colors.transparent,
                      )),
                    ),
                    child: Text(label,
                        style: JobsStyle.text(context, 11,
                            color: selected == index
                                ? JobsStyle.blue
                                : JobsStyle.muted,
                            weight: selected == index
                                ? FontWeight.w700
                                : FontWeight.w500)),
                  ),
                ),
              ),
          ]),
        ),
      );
}

String workspaceDate(DateTime date) => '${date.day.toString().padLeft(2, '0')}/'
    '${date.month.toString().padLeft(2, '0')}/${date.year}';

class ManagedJobSummary extends StatelessWidget {
  const ManagedJobSummary(this.entry, {super.key, this.action, this.metrics});
  final ManagedJob entry;
  final Widget? action, metrics;

  @override
  Widget build(BuildContext context) {
    final job = entry.job;
    final closedAt = entry.closedAt;
    final deadline = entry.deadline;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: JobsStyle.tint,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(job.icon, color: JobsStyle.blue, size: 21),
            ),
            const SizedBox(width: 9),
            Expanded(
              child: Wrap(
                spacing: 8,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(job.title,
                      style: workspaceText(context, 13, strong: true)),
                  WorkspaceBadge(entry.status.label,
                      neutral: entry.status == ManagedJobStatus.closed),
                ],
              ),
            ),
            if (action != null) action!,
          ]),
          const SizedBox(height: 6),
          Wrap(spacing: 10, runSpacing: 4, children: [
            WorkspaceMeta(Icons.public_outlined, job.category, size: 10),
            WorkspaceMeta(
                Icons.event_outlined, 'Đăng ${workspaceDate(entry.postedAt)}',
                size: 10),
            if (closedAt != null)
              WorkspaceMeta(Icons.event_available_outlined,
                  'Đóng ${workspaceDate(closedAt)}', size: 10)
            else if (deadline != null)
              WorkspaceMeta(
                  Icons.event_busy_outlined, 'Hạn ${workspaceDate(deadline)}',
                  size: 10),
          ]),
          const SizedBox(height: 7),
          Text(job.description, style: workspaceText(context, 12)),
          if (metrics != null) ...[const SizedBox(height: 9), metrics!],
        ],
      ),
    );
  }
}
