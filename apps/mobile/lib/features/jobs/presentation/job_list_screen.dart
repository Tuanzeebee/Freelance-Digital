import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../home/presentation/widgets/home_navigation_header.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'widgets/jobs_ui.dart';

class JobListScreen extends ConsumerStatefulWidget {
  const JobListScreen({super.key, required this.inbox});
  final InboxPreview inbox;
  @override
  ConsumerState<JobListScreen> createState() => _JobListScreenState();
}

class _JobListScreenState extends ConsumerState<JobListScreen> {
  String _query = '';
  JobCategory? _category;
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  /// The server searches; wait until typing pauses.
  void _search(String value) {
    _debounce?.cancel();
    _debounce = Timer(
      const Duration(milliseconds: 400),
      () => setState(() => _query = value.trim()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final query = (category: _category, q: _query, skills: '');
    final page = ref.watch(openJobsProvider(query));
    return JobsPage(
      appBar: ProvaTabAppBar(inbox: widget.inbox),
      title: 'Danh sách Job',
      subtitle: 'Khám phá các cơ hội freelance phù hợp với kỹ năng của bạn',
      showBack: false,
      children: [
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 18 * s),
          child: Wrap(
            spacing: 4,
            children: [
              TextButton.icon(
                onPressed: () => _showPostingSheet(context),
                icon: const Icon(Icons.add_box_outlined, size: 18),
                label: const Text('Đăng và quản lý job'),
              ),
              TextButton.icon(
                onPressed: () => context.push(RouteNames.jobApplications),
                icon: const Icon(HomeIcons.briefcase, size: 17),
                label: const Text('Job đang ứng tuyển'),
              ),
            ],
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(18 * s, 0, 18 * s, 12 * s),
          child: Row(
            children: [
              Expanded(
                child: JobAction(
                  label: 'Job gợi ý',
                  icon: Icons.stars_outlined,
                  outlined: true,
                  compact: true,
                  onPressed: () => context.push(RouteNames.jobRecommendations),
                ),
              ),
              SizedBox(width: 8 * s),
              Expanded(
                child: JobAction(
                  label: 'AI Matching',
                  icon: Icons.auto_awesome_rounded,
                  outlined: true,
                  compact: true,
                  onPressed: () => context.push(RouteNames.jobMatching),
                ),
              ),
            ],
          ),
        ),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 18 * s),
          child: TextField(
            key: const Key('job-search'),
            onChanged: _search,
            style: JobsStyle.text(12.5),
            decoration: JobsStyle.input(
              context,
              hint: 'Tìm kiếm job (ví dụ: React, Web3, UI/UX...)',
              prefix: const Icon(
                Icons.search_rounded,
                size: 20,
                color: JobsStyle.muted,
              ),
            ),
          ),
        ),
        SizedBox(height: 12 * s),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: EdgeInsets.symmetric(horizontal: 18 * s),
          child: Row(
            children: [
              for (final category in <JobCategory?>[
                null,
                ...JobCategory.values,
              ])
                Padding(
                  padding: EdgeInsets.only(right: 7 * s),
                  child: TextButton(
                    onPressed: () => setState(() => _category = category),
                    style: TextButton.styleFrom(
                      backgroundColor: _category == category
                          ? JobsStyle.blue
                          : Colors.white,
                      foregroundColor: _category == category
                          ? Colors.white
                          : JobsStyle.muted,
                      side: BorderSide(
                        color: _category == category
                            ? JobsStyle.blue
                            : JobsStyle.line,
                      ),
                      padding: EdgeInsets.symmetric(horizontal: 15 * s),
                      minimumSize: Size(0, 33 * s),
                      textStyle: JobsStyle.text(12),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(20),
                      ),
                    ),
                    child: Text(category?.label ?? 'Tất cả'),
                  ),
                ),
            ],
          ),
        ),
        SizedBox(height: 12 * s),
        AsyncView(
          value: page,
          onRetry: () => ref.invalidate(openJobsProvider(query)),
          data: (page) => Column(
            children: [
              if (page.items.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(28),
                  child: Text(
                    'Không tìm thấy job phù hợp.',
                    textAlign: TextAlign.center,
                    style: JobsStyle.text(14, color: JobsStyle.muted),
                  ),
                ),
              for (final view in page.items) JobCard(view: view),
              if (page.nextCursor != null)
                TextButton(
                  key: const Key('job-list-more'),
                  onPressed: () =>
                      ref.read(openJobsProvider(query).notifier).loadMore(),
                  child: const Text('Xem thêm'),
                ),
            ],
          ),
        ),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 18 * s),
          child: JobAction(
            label: 'Đăng job mới',
            outlined: true,
            icon: Icons.add_rounded,
            onPressed: () => context.push(RouteNames.jobCreate),
          ),
        ),
      ],
    );
  }

  Future<void> _showPostingSheet(BuildContext context) =>
      showModalBottomSheet<void>(
        context: context,
        showDragHandle: true,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (sheet) => SafeArea(
          top: false,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final (icon, title, detail, route) in const [
                  (
                    Icons.add_box_outlined,
                    'Đăng job mới',
                    'Tuyển freelancer cho dự án của bạn',
                    RouteNames.jobCreate,
                  ),
                  (
                    Icons.auto_awesome_rounded,
                    'AI gợi ý giá',
                    'Ước tính ngân sách trước khi đăng',
                    RouteNames.jobPricing,
                  ),
                  (
                    Icons.assignment_outlined,
                    'Job đã đăng',
                    'Xem đề xuất và trạng thái job',
                    RouteNames.jobManage,
                  ),
                ])
                  ListTile(
                    leading: Icon(icon, color: JobsStyle.blue),
                    title: Text(title),
                    subtitle: Text(detail),
                    onTap: () {
                      Navigator.pop(sheet);
                      context.push(route);
                    },
                  ),
              ],
            ),
          ),
        ),
      );
}

/// One open job in a list: opens its detail.
class JobCard extends StatelessWidget {
  const JobCard({super.key, required this.view, this.badge});
  final JobView view;

  /// Replaces the NDA/"Mới" badge (recommendations show skill matches).
  final Widget? badge;

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final job = view.job;
    final published = job.publishedAt;
    final fresh =
        published != null &&
        DateTime.now().difference(published) < const Duration(days: 3);
    return Padding(
      padding: EdgeInsets.fromLTRB(10 * s, 0, 10 * s, 8 * s),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          key: Key('job-card-${job.id}'),
          borderRadius: BorderRadius.circular(15 * s),
          onTap: () => context.push(RouteNames.jobDetailPath(job.id)),
          child: JobPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                JobSummary(
                  job: job,
                  trailing:
                      badge ??
                      (job.isNda
                          ? const JobBadge('NDA')
                          : fresh
                          ? const JobBadge('Mới', positive: true)
                          : null),
                ),
                SizedBox(height: 7 * s),
                Text(
                  jobBlurb(view),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: JobsStyle.text(12, color: JobsStyle.muted),
                ),
                SizedBox(height: 8 * s),
                JobTags(labels: job.skills),
                if (view.applicantsCount > 0) ...[
                  SizedBox(height: 6 * s),
                  Text(
                    '${view.applicantsCount} người đã ứng tuyển',
                    style: JobsStyle.text(10.5, color: JobsStyle.muted),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class JobBadge extends StatelessWidget {
  const JobBadge(this.label, {super.key, this.positive = false});
  final String label;
  final bool positive;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(
      color: positive ? const Color(0xFFCBF7E4) : const Color(0xFFDDF2FF),
      borderRadius: BorderRadius.circular(8),
    ),
    child: Text(
      label,
      style: JobsStyle.text(
        10.5,
        color: positive ? const Color(0xFF087E48) : JobsStyle.blue,
      ),
    ),
  );
}
