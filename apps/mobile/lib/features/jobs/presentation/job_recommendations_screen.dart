import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../profile/data/profile_models.dart';
import '../../profile/providers/profile_providers.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';
import '../../../core/config/app_prefs.dart';

/// Open jobs that share a skill with my profile (as web
/// `FreelancerRecommendations`), ranked by how many skills match.
class JobRecommendationsScreen extends ConsumerStatefulWidget {
  const JobRecommendationsScreen({super.key});

  @override
  ConsumerState<JobRecommendationsScreen> createState() =>
      _JobRecommendationsScreenState();
}

/// How many of [job]'s skills are among [mine] (case-insensitive).
int matchingSkills(Job job, Set<String> mine) =>
    job.skills.where((s) => mine.contains(s.toLowerCase())).length;

class _JobRecommendationsScreenState
    extends ConsumerState<JobRecommendationsScreen> {
  bool _newest = false;
  JobCategory? _category;

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(myProfileProvider);
    return JobWorkspaceFrame(
      title: tr('Job gợi ý dành cho bạn', 'Jobs recommended for you'),
      subtitle: tr(
        'Job đang mở có kỹ năng trùng với hồ sơ của bạn',
        'Open jobs whose skills match your profile',
      ),
      children: [
        AsyncView(
          value: profile,
          onRetry: () => ref.read(myProfileProvider.notifier).reload(),
          data: (p) => p.skills.isEmpty ? _noSkills() : _list(p.skills),
        ),
      ],
    );
  }

  Widget _noSkills() => JobPanel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          tr(
            'Thêm kỹ năng vào hồ sơ để nhận gợi ý job phù hợp.',
            'Add skills to your profile to get matching job suggestions.',
          ),
          style: workspaceText(13),
        ),
        const SizedBox(height: 10),
        JobAction(
          label: tr('Thiết lập kỹ năng', 'Set up skills'),
          compact: true,
          onPressed: () => context.push(RouteNames.profileSkills),
        ),
      ],
    ),
  );

  Widget _list(List<ProfileSkill> skills) {
    final names = [for (final s in skills) s.name];
    final mine = {for (final n in names) n.toLowerCase()};
    final query = (category: _category, q: '', skills: names.join(','));
    return AsyncView(
      value: ref.watch(openJobsProvider(query)),
      onRetry: () => ref.invalidate(openJobsProvider(query)),
      data: (page) {
        final jobs = [...page.items]
          ..sort(
            _newest
                ? (a, b) => (b.job.publishedAt ?? DateTime(0)).compareTo(
                    a.job.publishedAt ?? DateTime(0),
                  )
                : (a, b) => matchingSkills(
                    b.job,
                    mine,
                  ).compareTo(matchingSkills(a.job, mine)),
          );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _filters(),
            const SizedBox(height: 6),
            if (jobs.isEmpty)
              Padding(
                padding: const EdgeInsets.all(20),
                child: Text(
                  tr(
                    'Chưa có job đang mở khớp kỹ năng của bạn.',
                    'No open jobs match your skills yet.',
                  ),
                  textAlign: TextAlign.center,
                  style: workspaceText(13),
                ),
              ),
            for (final view in jobs)
              Padding(
                padding: const EdgeInsets.only(bottom: 9),
                child: _RecommendationCard(
                  view: view,
                  matched: matchingSkills(view.job, mine),
                ),
              ),
            if (page.nextCursor != null)
              TextButton(
                onPressed: () =>
                    ref.read(openJobsProvider(query).notifier).loadMore(),
                child: Text(tr('Xem thêm', 'See more')),
              ),
          ],
        );
      },
    );
  }

  Widget _filters() {
    Widget chip(String label, bool selected, VoidCallback onTap) => Padding(
      padding: const EdgeInsets.only(right: 5),
      child: ChoiceChip(
        label: Text(label),
        selected: selected,
        showCheckmark: false,
        selectedColor: JobsStyle.blue,
        backgroundColor: AppColors.surfaceSecondary,
        side: BorderSide(color: selected ? JobsStyle.blue : JobsStyle.line),
        shape: const StadiumBorder(),
        labelStyle: JobsStyle.text(
          11.5,
          color: selected ? Colors.white : JobsStyle.muted,
          weight: FontWeight.w600,
        ),
        onSelected: (_) => onTap(),
      ),
    );
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          chip(
            tr('Phù hợp nhất', 'Best match'),
            !_newest && _category == null,
            () => setState(() {
              _newest = false;
              _category = null;
            }),
          ),
          chip(tr('Mới', 'New'), _newest, () => setState(() => _newest = true)),
          for (final c in JobCategory.values)
            chip(
              c.label,
              _category == c,
              () => setState(() => _category = _category == c ? null : c),
            ),
        ],
      ),
    );
  }
}

class _RecommendationCard extends StatelessWidget {
  const _RecommendationCard({required this.view, required this.matched});
  final JobView view;
  final int matched;

  @override
  Widget build(BuildContext context) {
    final job = view.job;
    final (icon, color) = jobVisual(job.category);
    final days = job.publishedAt == null
        ? null
        : DateTime.now().difference(job.publishedAt!).inDays;
    return JobPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: color,
                  borderRadius: BorderRadius.circular(15),
                ),
                child: Icon(icon, color: Colors.white, size: 23),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(job.title, style: workspaceText(14, strong: true)),
                      const SizedBox(height: 3),
                      Text(jobKind(job), style: workspaceText(12)),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 12,
                        runSpacing: 4,
                        children: [
                          WorkspaceMeta(
                            Icons.shield_outlined,
                            jobBudget(job),
                            strong: true,
                            size: 12,
                          ),
                          WorkspaceMeta(
                            Icons.schedule,
                            jobDuration(job),
                            size: 11,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 6),
              _Score(matched: matched, total: job.skills.length),
            ],
          ),
          const SizedBox(height: 7),
          Text(
            jobBlurb(view),
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
            style: workspaceText(12),
          ),
          const SizedBox(height: 7),
          JobTags(labels: job.skills, dense: true),
          const SizedBox(height: 3),
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: 10,
                  runSpacing: 2,
                  children: [
                    if (days != null)
                      Text(
                        days == 0
                            ? tr('Đăng hôm nay', 'Posted today')
                            : tr(
                                'Đăng $days ngày trước',
                                days == 1
                                    ? 'Posted 1 day ago'
                                    : 'Posted $days days ago',
                              ),
                        style: workspaceText(10),
                      ),
                    Text(
                      tr(
                        '${view.applicantsCount} người đã ứng tuyển',
                        '${view.applicantsCount} applicants',
                      ),
                      style: workspaceText(10),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              SizedBox(
                width: 90,
                child: JobAction(
                  label: 'Xem job',
                  compact: true,
                  onPressed: () =>
                      context.push(RouteNames.jobDetailPath(job.id)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// "x/y kỹ năng khớp" (owner decision 13/11: no invented score).
class _Score extends StatelessWidget {
  const _Score({required this.matched, required this.total});
  final int matched, total;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      SizedBox.square(
        dimension: 49,
        child: Stack(
          alignment: Alignment.center,
          fit: StackFit.expand,
          children: [
            CircularProgressIndicator(
              value: total == 0 ? 0 : matched / total,
              semanticsLabel: tr(
                '$matched trên $total kỹ năng khớp',
                '$matched of $total skills match',
              ),
              strokeWidth: 4,
              color: const Color(0xFF00965C),
              backgroundColor: AppColors.border,
            ),
            Center(
              child: ExcludeSemantics(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    '$matched/$total',
                    style: workspaceText(14, strong: true),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: 4),
      SizedBox(
        width: 56,
        child: Text(
          tr('kỹ năng khớp', 'skills match'),
          textAlign: TextAlign.center,
          style: workspaceText(9.5, strong: true),
        ),
      ),
    ],
  );
}
