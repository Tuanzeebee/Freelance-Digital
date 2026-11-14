import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/router/route_names.dart';
import '../data/job_preview.dart';
import 'widgets/jobs_ui.dart';

class AiMatchingScreen extends StatefulWidget {
  const AiMatchingScreen({
    super.key,
    this.showManagement = false,
    this.job = const JobPreview(
      title: 'Xây dựng dApp staking\ntrên Ethereum',
      company: 'BlockWave Labs',
      budget: 'US\$ 2,000 - 5,000',
      duration: '1 – 2 tháng',
      skills: ['React', 'Smart Contract', 'Next.js', '+1'],
      description: '',
    ),
  });
  final JobPreview job;
  final bool showManagement;
  @override
  State<AiMatchingScreen> createState() => _AiMatchingScreenState();
}

class _AiMatchingScreenState extends State<AiMatchingScreen> {
  int _tab = 0;
  final Set<int> _saved = {};
  final Set<int> _invited = {};
  static const _people =
      <
        (
          String,
          String,
          int,
          String,
          String,
          List<String>,
          Rect,
          List<Rect>,
          String,
        )
      >[
        (
          'Nguyễn Minh Đức',
          'Blockchain Developer',
          96,
          '4.9',
          '128',
          ['Solidity', 'React', 'Next.js', 'Web3'],
          Rect.fromLTWH(475, 454, 67, 68),
          [Rect.fromLTWH(472, 586, 153, 56), Rect.fromLTWH(634, 586, 99, 56)],
          '+3',
        ),
        (
          'Trần Mai Anh',
          'Fullstack Web3 Developer',
          92,
          '4.8',
          '96',
          ['React', 'TypeScript', 'Smart Contract', 'UI/UX'],
          Rect.fromLTWH(476, 725, 66, 63),
          [
            Rect.fromLTWH(473, 851, 81, 54),
            Rect.fromLTWH(563, 851, 73, 54),
            Rect.fromLTWH(644, 851, 90, 54),
          ],
          '+2',
        ),
      ];

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final visible = [
      for (int i = 0; i < _people.length; i++)
        if (_tab == 0 ||
            (_tab == 1 && _saved.contains(i)) ||
            (_tab == 2 && _invited.contains(i)))
          i,
    ];
    return JobsPage(
      title: 'AI Matching Engine',
      subtitle:
          'Sử dụng AI để tìm kiếm freelancer phù hợp nhất với yêu cầu dự án của bạn',
      headingArt: ReferenceArtwork(
        region: const Rect.fromLTWH(729, 70, 99, 156),
        width: 99 * s,
        height: 156 * s,
      ),
      children: [
        SizedBox(height: 20 * s),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 10 * s),
          child: JobPanel(
            padding: 15,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                JobSummary(
                  job: widget.job,
                  company: false,
                  remote: false,
                  trailing: SizedBox(
                    width: 71 * s,
                    child: JobAction(
                      compact: true,
                      label: 'Xem job',
                      outlined: true,
                      onPressed: () => _showJob(context),
                    ),
                  ),
                ),
                SizedBox(height: 10 * s),
                JobTags(labels: widget.job.skills.take(4).toList()),
              ],
            ),
          ),
        ),
        if (widget.showManagement)
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 18 * s),
            child: Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => context.push(RouteNames.jobManage),
                icon: const Icon(Icons.assignment_outlined, size: 17),
                label: const Text('Quản lý Job đã đăng'),
              ),
            ),
          ),
        SizedBox(height: 12 * s),
        Row(
          children: [
            for (final (index, label) in [
              (0, 'Đề xuất (${_people.length})'),
              (1, 'Đã lưu (${_saved.length})'),
              (2, 'Đã mời (${_invited.length})'),
            ])
              Expanded(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    border: Border(
                      bottom: BorderSide(
                        color: _tab == index ? JobsStyle.blue : JobsStyle.line,
                        width: _tab == index ? 2 : 1,
                      ),
                    ),
                  ),
                  child: TextButton(
                    onPressed: () => setState(() => _tab = index),
                    style: TextButton.styleFrom(
                      foregroundColor: _tab == index
                          ? JobsStyle.blue
                          : JobsStyle.muted,
                      padding: EdgeInsets.symmetric(vertical: 13 * s),
                      textStyle: JobsStyle.text(12.5, weight: FontWeight.w600),
                    ),
                    child: Text(label),
                  ),
                ),
              ),
          ],
        ),
        SizedBox(height: 12 * s),
        if (visible.isEmpty)
          Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              _tab == 1
                  ? 'Bạn chưa lưu freelancer nào.'
                  : 'Bạn chưa mời freelancer nào.',
              textAlign: TextAlign.center,
              style: JobsStyle.text(13, color: JobsStyle.muted),
            ),
          ),
        for (final index in visible)
          Padding(
            padding: EdgeInsets.fromLTRB(10 * s, 0, 10 * s, 9 * s),
            child: _freelancer(index),
          ),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 18 * s),
          child: JobAction(
            label: 'Khám phá danh sách Job',
            outlined: true,
            onPressed: () => context.go(RouteNames.jobs),
          ),
        ),
      ],
    );
  }

  Widget _freelancer(int index) {
    final s = JobsStyle.scale(context);
    final person = _people[index];
    return JobPanel(
      highlighted: index == 0,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 72 * s,
                height: 73 * s,
                child: Stack(
                  children: [
                    Positioned(
                      left: 4 * s,
                      top: 2 * s,
                      child: ClipOval(
                        child: ReferenceArtwork(
                          region: person.$7,
                          width: 66 * s,
                          height: 66 * s,
                        ),
                      ),
                    ),
                    Positioned(
                      left: -2 * s,
                      top: -6 * s,
                      child: Container(
                        width: 25 * s,
                        height: 25 * s,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: index == 0
                              ? JobsStyle.blue
                              : const Color(0xFFEAF0FA),
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 2),
                        ),
                        child: Text(
                          '${index + 1}',
                          style: JobsStyle.text(
                            13,
                            weight: FontWeight.w700,
                            color: index == 0 ? Colors.white : JobsStyle.ink,
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      right: 0,
                      bottom: 7 * s,
                      child: Icon(
                        Icons.check_circle,
                        color: const Color(0xFF0BB56A),
                        size: 18 * s,
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(width: 9 * s),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            person.$1,
                            style: JobsStyle.text(
                              13.5,
                              weight: FontWeight.w700,
                            ),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Icon(
                          Icons.verified_rounded,
                          color: const Color(0xFF0BB56A),
                          size: 14 * s,
                        ),
                      ],
                    ),
                    SizedBox(height: 3 * s),
                    Text(
                      person.$2,
                      style: JobsStyle.text(11.5, color: JobsStyle.muted),
                    ),
                    Row(
                      children: [
                        if (index == 0)
                          Flexible(
                            child: Container(
                              padding: EdgeInsets.symmetric(
                                horizontal: 9 * s,
                                vertical: 4 * s,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0xFFC9F5E2),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                'Top match',
                                style: JobsStyle.text(
                                  10.5,
                                  color: const Color(0xFF087E48),
                                  weight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ),
                        SizedBox(
                          width: 29 * s,
                          height: 28 * s,
                          child: IconButton(
                            tooltip: _saved.contains(index)
                                ? 'Bỏ lưu freelancer'
                                : 'Lưu freelancer',
                            padding: EdgeInsets.zero,
                            onPressed: () => setState(() {
                              if (!_saved.add(index)) {
                                _saved.remove(index);
                              }
                            }),
                            icon: Icon(
                              _saved.contains(index)
                                  ? Icons.bookmark_rounded
                                  : Icons.bookmark_border_rounded,
                              size: 17 * s,
                              color: JobsStyle.muted,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              SizedBox(width: 5 * s),
              SizedBox(
                width:
                    62 *
                    s *
                    math.max(1, MediaQuery.textScalerOf(context).scale(1)),
                height:
                    62 *
                    s *
                    math.max(1, MediaQuery.textScalerOf(context).scale(1)),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox.expand(
                      child: CircularProgressIndicator(
                        value: person.$3 / 100,
                        strokeWidth: 4 * s,
                        backgroundColor: const Color(0xFFE0EBFC),
                        color: index == 0
                            ? const Color(0xFF00AFF2)
                            : JobsStyle.blue,
                      ),
                    ),
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '${person.$3}%',
                          style: JobsStyle.text(
                            16,
                            color: JobsStyle.blue,
                            weight: FontWeight.w800,
                          ),
                        ),
                        Text(
                          'Phù hợp',
                          style: JobsStyle.text(8.5, color: JobsStyle.muted),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          Wrap(
            spacing: 24 * s,
            runSpacing: 5 * s,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.star_rounded,
                    color: const Color(0xFFFFAF00),
                    size: 18 * s,
                  ),
                  SizedBox(width: 4 * s),
                  Flexible(
                    child: Text(
                      '${person.$4} (${person.$5} đánh giá)',
                      style: JobsStyle.text(12, color: JobsStyle.muted),
                    ),
                  ),
                ],
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.location_on_outlined,
                    size: 15 * s,
                    color: JobsStyle.muted,
                  ),
                  SizedBox(width: 4 * s),
                  Text(
                    'Việt Nam',
                    style: JobsStyle.text(12, color: JobsStyle.muted),
                  ),
                ],
              ),
            ],
          ),
          SizedBox(height: 6 * s),
          JobTags(labels: person.$6),
          SizedBox(height: 8 * s),
          SizedBox(
            height: 54 * s,
            child: Row(
              children: [
                for (final region in person.$8) ...[
                  Expanded(
                    flex: region.width.round(),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(7),
                      child: LayoutBuilder(
                        builder: (_, constraints) => ReferenceArtwork(
                          region: region,
                          width: constraints.maxWidth,
                          height: 54 * s,
                        ),
                      ),
                    ),
                  ),
                  SizedBox(width: 7 * s),
                ],
                Expanded(
                  flex: 65,
                  child: Container(
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: const Color(0xFF19243E),
                      borderRadius: BorderRadius.circular(7),
                    ),
                    child: Text(
                      person.$9,
                      style: JobsStyle.text(13, color: Colors.white),
                    ),
                  ),
                ),
              ],
            ),
          ),
          SizedBox(height: 9 * s),
          Row(
            children: [
              Expanded(
                flex: 5,
                child: JobAction(
                  label: 'Xem profile',
                  outlined: true,
                  onPressed: () => _showProfile(index),
                ),
              ),
              SizedBox(width: 8 * s),
              Expanded(
                flex: 6,
                child: JobAction(
                  label: _invited.contains(index) ? 'Đã mời' : 'Mời ứng tuyển',
                  icon: Icons.send_outlined,
                  onPressed: () => setState(() => _invited.add(index)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  void _showJob(BuildContext context) => showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (sheet) => SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            JobSummary(job: widget.job),
            const SizedBox(height: 14),
            Text(
              widget.job.description.isEmpty
                  ? JobPreview.samples.first.description
                  : widget.job.description,
              style: JobsStyle.text(14),
            ),
            const SizedBox(height: 14),
            JobTags(labels: widget.job.skills),
            const SizedBox(height: 16),
            JobAction(
              label: 'Xem danh sách Job',
              onPressed: () {
                Navigator.pop(sheet);
                context.go(RouteNames.jobs);
              },
            ),
          ],
        ),
      ),
    ),
  );

  void _showProfile(int index) => showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (sheet) => SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _people[index].$1,
              style: JobsStyle.text(20, weight: FontWeight.w700),
            ),
            Text(
              _people[index].$2,
              style: JobsStyle.text(14, color: JobsStyle.muted),
            ),
            const SizedBox(height: 12),
            JobTags(labels: _people[index].$6),
            const SizedBox(height: 12),
            Text(
              '${_people[index].$3}% phù hợp · ${_people[index].$4} sao · Việt Nam',
              style: JobsStyle.text(14),
            ),
            const SizedBox(height: 16),
            JobAction(
              label: _invited.contains(index) ? 'Đã mời' : 'Mời ứng tuyển',
              onPressed: () {
                setState(() => _invited.add(index));
                Navigator.pop(sheet);
              },
            ),
          ],
        ),
      ),
    ),
  );
}
