import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/router/route_names.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../../home/presentation/widgets/home_navigation_header.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_preview.dart';
import 'widgets/jobs_ui.dart';

class JobListScreen extends StatefulWidget {
  const JobListScreen({super.key, required this.inbox});
  final InboxPreview inbox;
  @override
  State<JobListScreen> createState() => _JobListScreenState();
}

class _JobListScreenState extends State<JobListScreen> {
  String _query = '';
  String _category = 'Web3';
  bool _savedOnly = false;
  final Set<JobPreview> _saved = {};
  static const _categories = ['Tất cả', 'Web3', 'Frontend', 'UI/UX', 'DeFi'];

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final jobs = JobPreview.samples.where((job) {
      final search =
          '${job.title} ${job.company} ${job.skills.join(' ')}'.toLowerCase();
      final category = switch (_category) {
        'Frontend' => job.skills.contains('React'),
        'UI/UX' => job.category == 'UI/UX',
        'DeFi' => search.contains('staking') || search.contains('defi'),
        _ => true,
      };
      return search.contains(_query.toLowerCase().trim()) &&
          category &&
          (!_savedOnly || _saved.contains(job));
    }).toList();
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
              child: Row(children: [
                Expanded(
                    child: JobAction(
                        label: 'Job gợi ý',
                        icon: Icons.stars_outlined,
                        outlined: true,
                        compact: true,
                        onPressed: () =>
                            context.push(RouteNames.jobRecommendations))),
                SizedBox(width: 8 * s),
                Expanded(
                    child: JobAction(
                        label: 'AI Matching',
                        icon: Icons.auto_awesome_rounded,
                        outlined: true,
                        compact: true,
                        onPressed: () => context.push(RouteNames.jobMatching))),
              ])),
          Padding(
              padding: EdgeInsets.symmetric(horizontal: 18 * s),
              child: Row(children: [
                Expanded(
                    child: TextField(
                        key: const Key('job-search'),
                        onChanged: (value) => setState(() => _query = value),
                        style: JobsStyle.text(12.5),
                        decoration: JobsStyle.input(context,
                            hint: 'Tìm kiếm job (ví dụ: React, Web3, UI/UX...)',
                            prefix: const Icon(Icons.search_rounded,
                                size: 20, color: JobsStyle.muted)))),
                SizedBox(width: 8 * s),
                IconButton(
                    tooltip: 'Lọc job',
                    onPressed: _showFilters,
                    style: IconButton.styleFrom(
                        side: const BorderSide(color: JobsStyle.line),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12))),
                    icon: Icon(Icons.filter_list_rounded,
                        color: _savedOnly ? JobsStyle.ink : JobsStyle.blue)),
              ])),
          SizedBox(height: 12 * s),
          SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: EdgeInsets.symmetric(horizontal: 18 * s),
              child: Row(
                  children: _categories
                      .map((category) => Padding(
                          padding: EdgeInsets.only(right: 7 * s),
                          child: TextButton(
                              onPressed: () =>
                                  setState(() => _category = category),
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
                                          : JobsStyle.line),
                                  padding:
                                      EdgeInsets.symmetric(horizontal: 15 * s),
                                  minimumSize: Size(0, 33 * s),
                                  textStyle: JobsStyle.text(12),
                                  shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(20))),
                              child: Text(category))))
                      .toList())),
          SizedBox(height: 12 * s),
          if (jobs.isEmpty)
            Padding(
                padding: const EdgeInsets.all(28),
                child: Text('Không tìm thấy job phù hợp.',
                    textAlign: TextAlign.center,
                    style: JobsStyle.text(14, color: JobsStyle.muted))),
          for (final job in jobs)
            Padding(
                padding: EdgeInsets.fromLTRB(10 * s, 0, 10 * s, 8 * s),
                child: Material(
                    color: Colors.transparent,
                    child: InkWell(
                      borderRadius: BorderRadius.circular(15 * s),
                      onTap: () =>
                          context.push(RouteNames.jobApply, extra: job),
                      child: JobPanel(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                            JobSummary(
                                job: job,
                                trailing: Column(children: [
                                  _badge(job.matched ? 'Phù hợp' : 'Mới',
                                      job.matched),
                                  SizedBox(height: 2 * s),
                                  SizedBox(
                                      width: 28 * s,
                                      height: 30 * s,
                                      child: IconButton(
                                          tooltip: _saved.contains(job)
                                              ? 'Bỏ lưu job'
                                              : 'Lưu job',
                                          padding: EdgeInsets.zero,
                                          onPressed: () => setState(() {
                                                if (!_saved.add(job)) {
                                                  _saved.remove(job);
                                                }
                                              }),
                                          icon: Icon(
                                              _saved.contains(job)
                                                  ? Icons.bookmark_rounded
                                                  : Icons
                                                      .bookmark_border_rounded,
                                              color: JobsStyle.muted,
                                              size: 19 * s))),
                                ])),
                            SizedBox(height: 7 * s),
                            Text(job.description,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style:
                                    JobsStyle.text(12, color: JobsStyle.muted)),
                            SizedBox(height: 8 * s),
                            JobTags(labels: job.skills),
                          ])),
                    ))),
          Padding(
              padding: EdgeInsets.symmetric(horizontal: 18 * s),
              child: JobAction(
                  label: 'Đăng job mới',
                  outlined: true,
                  icon: Icons.add_rounded,
                  onPressed: () => context.push(RouteNames.jobCreate))),
        ]);
  }

  Widget _badge(String label, bool matched) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
          color: matched ? const Color(0xFFCBF7E4) : const Color(0xFFDDF2FF),
          borderRadius: BorderRadius.circular(8)),
      child: Text(label,
          style: JobsStyle.text(10.5,
              color: matched ? const Color(0xFF087E48) : JobsStyle.blue)));

  Future<void> _showPostingSheet(BuildContext context) =>
      showModalBottomSheet<void>(
        context: context,
        showDragHandle: true,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (sheet) => SafeArea(
          top: false,
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              for (final (icon, title, detail, route) in const [
                (
                  Icons.add_box_outlined,
                  'Đăng job mới',
                  'Tuyển freelancer cho dự án của bạn',
                  RouteNames.jobCreate
                ),
                (
                  Icons.auto_awesome_rounded,
                  'AI gợi ý giá',
                  'Ước tính ngân sách trước khi đăng',
                  RouteNames.jobPricing
                ),
                (
                  Icons.assignment_outlined,
                  'Job đã đăng',
                  'Xem đề xuất và trạng thái job',
                  RouteNames.jobManage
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
            ]),
          ),
        ),
      );

  void _showFilters() => showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
          child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text('Lọc danh sách Job',
                    style: JobsStyle.text(18, weight: FontWeight.w700)),
                SwitchListTile(
                    title: const Text('Chỉ xem job đã lưu'),
                    value: _savedOnly,
                    onChanged: (value) {
                      setState(() => _savedOnly = value);
                      Navigator.pop(sheetContext);
                    }),
                TextButton(
                    onPressed: () {
                      setState(() {
                        _category = 'Tất cả';
                        _savedOnly = false;
                      });
                      Navigator.pop(sheetContext);
                    },
                    child: const Text('Đặt lại bộ lọc')),
              ]))));
}
