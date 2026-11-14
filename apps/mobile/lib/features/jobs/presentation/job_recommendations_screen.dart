import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_preview.dart';
import '../data/job_workspace_preview.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';

class JobRecommendationsScreen extends StatefulWidget {
  const JobRecommendationsScreen({super.key, required this.inbox});
  final InboxPreview inbox;

  @override
  State<JobRecommendationsScreen> createState() =>
      _JobRecommendationsScreenState();
}

class _JobRecommendationsScreenState extends State<JobRecommendationsScreen> {
  static const _filters = [
    'Phù hợp nhất',
    'Mới',
    'Web3',
    'Frontend',
    'Blockchain',
  ];
  String _filter = _filters.first;

  @override
  Widget build(BuildContext context) {
    final jobs = JobWorkspacePreview.recommendations.where((entry) {
      final job = entry.job;
      return switch (_filter) {
        'Frontend' => job.category == 'Frontend',
        'Blockchain' =>
          job.category == 'Blockchain' || job.skills.contains('Solidity'),
        'Web3' => job.category == 'Web3' || job.skills.contains('Web3'),
        _ => true,
      };
    }).toList();
    jobs.sort(
      _filter == 'Mới'
          ? (a, b) => a.daysAgo.compareTo(b.daysAgo)
          : (a, b) => b.score.compareTo(a.score),
    );

    return JobWorkspaceFrame(
      inbox: widget.inbox,
      freelancer: true,
      title: 'Job gợi ý dành cho bạn',
      subtitle: 'Gợi ý mẫu dựa trên hồ sơ, kỹ năng và kinh nghiệm',
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final filter in _filters)
                Padding(
                  padding: const EdgeInsets.only(right: 5),
                  child: ChoiceChip(
                    label: Text(filter),
                    selected: filter == _filter,
                    showCheckmark: false,
                    selectedColor: JobsStyle.blue,
                    backgroundColor: AppColors.surfaceSecondary,
                    side: BorderSide(
                      color: filter == _filter
                          ? JobsStyle.blue
                          : JobsStyle.line,
                    ),
                    shape: const StadiumBorder(),
                    labelStyle: JobsStyle.text(
                      11.5,
                      color: filter == _filter ? Colors.white : JobsStyle.muted,
                      weight: FontWeight.w600,
                    ),
                    onSelected: (_) => setState(() => _filter = filter),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 6),
        for (final entry in jobs)
          Padding(
            padding: const EdgeInsets.only(bottom: 9),
            child: _RecommendationCard(
              entry: entry,
              applyDirectly: entry.job.category == 'Frontend',
              onApply: () => _apply(entry.job),
              onView: () => _view(entry.job),
            ),
          ),
      ],
    );
  }

  void _apply(JobPreview job) => context.push(RouteNames.jobApply, extra: job);

  Future<void> _view(JobPreview job) async {
    final apply = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: Text(job.title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${job.company} · ${job.budget} · ${job.duration}'),
            const SizedBox(height: 9),
            Text(job.description),
            const SizedBox(height: 9),
            JobTags(labels: job.skills),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Đóng'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Ứng tuyển'),
          ),
        ],
      ),
    );
    if (mounted && apply == true) _apply(job);
  }
}

class _RecommendationCard extends StatelessWidget {
  const _RecommendationCard({
    required this.entry,
    required this.applyDirectly,
    required this.onApply,
    required this.onView,
  });
  final SuggestedJob entry;
  final bool applyDirectly;
  final VoidCallback onApply, onView;

  @override
  Widget build(BuildContext context) {
    final job = entry.job;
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
                  color: job.color,
                  borderRadius: BorderRadius.circular(15),
                ),
                child: Icon(job.icon, color: Colors.white, size: 23),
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
                      Row(
                        children: [
                          Flexible(
                            child: Text(job.company, style: workspaceText(12)),
                          ),
                          const SizedBox(width: 5),
                          const Icon(
                            Icons.verified_rounded,
                            color: JobsStyle.blue,
                            size: 14,
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 12,
                        runSpacing: 4,
                        children: [
                          WorkspaceMeta(
                            Icons.shield_outlined,
                            job.budget,
                            strong: true,
                            size: 12,
                          ),
                          WorkspaceMeta(Icons.schedule, job.duration, size: 11),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 6),
              _Score(entry.score),
            ],
          ),
          const SizedBox(height: 7),
          Text(job.description, style: workspaceText(12)),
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
                    Text(
                      'Đăng ${entry.daysAgo} ngày trước',
                      style: workspaceText(10),
                    ),
                    Text(
                      '${entry.applicants} người đã ứng tuyển',
                      style: workspaceText(10),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              SizedBox(
                width: 90,
                child: JobAction(
                  label: applyDirectly ? 'Ứng tuyển' : 'Xem job',
                  compact: true,
                  onPressed: applyDirectly ? onApply : onView,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Score extends StatelessWidget {
  const _Score(this.score);
  final int score;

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
              value: score / 100,
              semanticsLabel: 'Điểm phù hợp mẫu',
              strokeWidth: 4,
              color: const Color(0xFF00965C),
              backgroundColor: AppColors.border,
            ),
            Center(
              child: ExcludeSemantics(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    '$score%',
                    style: workspaceText(14, strong: true),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: 4),
      const WorkspaceBadge('Phù hợp'),
    ],
  );
}
