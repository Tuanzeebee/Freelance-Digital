import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_workspace_preview.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';

class JobPricingScreen extends StatefulWidget {
  const JobPricingScreen({
    super.key,
    required this.inbox,
    this.returnToDraft = false,
  });
  final InboxPreview inbox;
  final bool returnToDraft;

  @override
  State<JobPricingScreen> createState() => _JobPricingScreenState();
}

class _JobPricingScreenState extends State<JobPricingScreen> {
  static const _types = ['Development', 'Thiết kế UI/UX', 'Kiểm thử'];
  static const _complexities = ['Cơ bản', 'Trung bình', 'Phức tạp'];
  static const _periods = ['2–4 tuần', '1 - 3 tháng', '3–6 tháng'];
  static const _skillOptions = [
    'Solidity',
    'React',
    'Node.js',
    'Web3',
    'TypeScript',
    'Smart Contract',
    'Figma',
    'Next.js',
    'Python',
  ];
  final _skills = _skillOptions.take(4).toSet();
  int _type = 0, _complexity = 2, _period = 1;
  RangeValues? _adjusted;

  @override
  Widget build(BuildContext context) {
    // Sample estimate in millions of VND. Production pricing comes from the gateway.
    final minimum =
        [18, 13, 11][_type] +
        _complexity * 4 +
        _period * 4 +
        _skills.length -
        4;
    final maximum = minimum + 10 + _complexity * 2 + _period;
    final selected =
        _adjusted ?? RangeValues(minimum.toDouble(), maximum.toDouble());
    final weeks = ['2–4 tuần', '6–10 tuần', '12–20 tuần'][_period];
    final typical = (minimum + maximum) ~/ 2;
    return JobWorkspaceFrame(
      inbox: widget.inbox,
      title: 'AI Suggest giá cho Job',
      subtitle:
          'Nhập thông tin job để xem khoảng ngân sách phù hợp với phạm vi công việc',
      footer: JobAction(
        label: 'Áp dụng ngân sách',
        icon: Icons.arrow_forward_rounded,
        onPressed: () {
          final JobBudget budget = (
            minimum: selected.start.round() * 1000000,
            maximum: selected.end.round() * 1000000,
          );
          if (widget.returnToDraft && context.canPop()) {
            context.pop(budget);
          } else {
            context.push(RouteNames.jobCreate, extra: budget);
          }
        },
      ),
      children: [
        JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Thông tin job', style: workspaceText(15, strong: true)),
              const SizedBox(height: 9),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: _choice(
                      'Loại job',
                      _types,
                      _type,
                      (value) => _type = value,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _choice(
                      'Độ phức tạp',
                      _complexities,
                      _complexity,
                      (value) => _complexity = value,
                      icon: Icons.bar_chart_rounded,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              _choice(
                'Thời gian dự kiến',
                _periods,
                _period,
                (value) => _period = value,
              ),
              const SizedBox(height: 8),
              const JobFieldLabel('Kỹ năng yêu cầu (tối đa 5)'),
              Material(
                color: AppColors.surfaceSecondary,
                shape: RoundedRectangleBorder(
                  side: const BorderSide(color: JobsStyle.line),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: _chooseSkills,
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 44),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 5,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: _skills.isEmpty
                              ? Text('Chọn kỹ năng', style: workspaceText(12))
                              : JobTags(labels: _skills.toList(), dense: true),
                        ),
                        const Icon(
                          Icons.expand_more,
                          size: 18,
                          color: JobsStyle.muted,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        DecoratedBox(
          decoration: BoxDecoration(
            color: JobsStyle.tint,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(
                          Icons.auto_awesome_rounded,
                          color: JobsStyle.blue,
                          size: 20,
                        ),
                        const SizedBox(width: 7),
                        Expanded(
                          child: Text(
                            'Gợi ý từ AI',
                            style: JobsStyle.text(
                              16,
                              color: JobsStyle.blue,
                              weight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'Ước tính mẫu theo loại job, độ phức tạp và thời gian',
                      style: workspaceText(11),
                    ),
                  ],
                ),
              ),
              JobPanel(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Khoảng ngân sách đề xuất',
                                style: workspaceText(12),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${selected.start.round()}–${selected.end.round()} triệu ₫',
                                style: JobsStyle.text(
                                  22,
                                  weight: FontWeight.w800,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 5),
                        const Flexible(
                          child: WorkspaceBadge('Độ tin cậy mẫu · 85%'),
                        ),
                      ],
                    ),
                    RangeSlider(
                      min: minimum - 6,
                      max: maximum + 10,
                      divisions: maximum - minimum + 16,
                      values: selected,
                      labels: RangeLabels(
                        '${selected.start.round()} triệu ₫',
                        '${selected.end.round()} triệu ₫',
                      ),
                      semanticFormatterCallback: (value) =>
                          '${value.round()} triệu đồng',
                      onChanged: (value) => setState(() => _adjusted = value),
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('${minimum - 6} triệu', style: workspaceText(10)),
                        Text('${maximum + 10} triệu', style: workspaceText(10)),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: _PricingMetric(
                            Icons.schedule,
                            'Thời gian ước tính',
                            weeks,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: _PricingMetric(
                            Icons.bar_chart_rounded,
                            'Mức giá tham chiếu',
                            '$typical triệu ₫',
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 7),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: AppColors.surfaceSecondary,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(9),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'So sánh thị trường',
                              style: workspaceText(12, strong: true),
                            ),
                            const SizedBox(height: 5),
                            WorkspaceMeta(
                              Icons.check_rounded,
                              'Giá tham chiếu theo loại job: ${_types[_type]}',
                            ),
                            const SizedBox(height: 3),
                            const WorkspaceMeta(
                              Icons.check_rounded,
                              'Ước tính theo độ phức tạp và thời lượng đã chọn',
                            ),
                            const SizedBox(height: 3),
                            WorkspaceMeta(
                              Icons.check_rounded,
                              '${_skills.length} kỹ năng trong phạm vi công việc',
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _choice(
    String label,
    List<String> options,
    int index,
    ValueChanged<int> update, {
    IconData? icon,
  }) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      JobFieldLabel(label),
      DropdownButtonFormField<int>(
        initialValue: index,
        isExpanded: true,
        style: workspaceText(12, strong: true),
        decoration: JobsStyle.input(
          context,
          prefix: icon == null
              ? null
              : Icon(icon, size: 18, color: JobsStyle.blue),
        ),
        items: [
          for (final (index, option) in options.indexed)
            DropdownMenuItem(
              value: index,
              child: Text(option, overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (value) => setState(() {
          update(value!);
          _adjusted = null;
        }),
      ),
    ],
  );

  Future<void> _chooseSkills() async {
    final draft = _skills.toSet();
    final selected = await showModalBottomSheet<Set<String>>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (_, update) => SafeArea(
          top: false,
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Kỹ năng yêu cầu (${draft.length}/5)',
                  style: workspaceText(16, strong: true),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final skill in _skillOptions)
                      FilterChip(
                        label: Text(skill),
                        selected: draft.contains(skill),
                        onSelected: !draft.contains(skill) && draft.length >= 5
                            ? null
                            : (on) => update(() {
                                if (on) {
                                  draft.add(skill);
                                } else {
                                  draft.remove(skill);
                                }
                              }),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                JobAction(
                  label: 'Lưu kỹ năng',
                  onPressed: () => Navigator.pop(sheetContext, draft),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (!mounted || selected == null) return;
    setState(() {
      _skills
        ..clear()
        ..addAll(selected);
      _adjusted = null;
    });
  }
}

class _PricingMetric extends StatelessWidget {
  const _PricingMetric(this.icon, this.label, this.value);
  final IconData icon;
  final String label, value;

  @override
  Widget build(BuildContext context) => JobPanel(
    padding: 8,
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: JobsStyle.blue, size: 18),
        const SizedBox(width: 6),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: workspaceText(10)),
              Text(value, style: workspaceText(13, strong: true)),
            ],
          ),
        ),
      ],
    ),
  );
}
