import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../inbox/data/inbox_preview.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'widgets/job_workspace_ui.dart';
import 'widgets/jobs_ui.dart';
import '../../../core/config/app_prefs.dart';

/// What the post form already knows when it asks for a budget.
typedef JobPricingSeed = ({
  JobCategory? category,
  JobLevel level,
  String title,
  List<String> skills,
});

/// `12000000` → `12 triệu ₫`, `8500000` → `8,5 triệu ₫`.
String millions(int vnd) {
  if (vnd < 1000000) return formatVnd(vnd);
  final m = (vnd / 100000).round() / 10;
  final text = m == m.roundToDouble()
      ? m.toStringAsFixed(0)
      : m.toStringAsFixed(1).replaceAll('.', ',');
  return tr('$text triệu ₫', '$text million ₫');
}

String _millionsRange(int lo, int hi) =>
    '${millions(lo).replaceAll(tr(' triệu ₫', ' million ₫'), '')}–${millions(hi)}';

/// AI budget (ADR-013): VN day rate × work days from `/pricing/job-budget`.
/// Only public fields go out: category, level, title, skills, work days.
class JobPricingScreen extends ConsumerStatefulWidget {
  const JobPricingScreen({
    super.key,
    required this.inbox,
    this.returnToDraft = false,
    this.seed,
  });
  final InboxPreview inbox;
  final bool returnToDraft;
  final JobPricingSeed? seed;

  @override
  ConsumerState<JobPricingScreen> createState() => _JobPricingScreenState();
}

class _JobPricingScreenState extends ConsumerState<JobPricingScreen> {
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
  late JobCategory? _category = widget.seed?.category;
  late JobLevel _level = widget.seed?.level ?? JobLevel.intermediate;
  late final Set<String> _skills = {...?widget.seed?.skills.take(5)};
  final _days = TextEditingController();
  Timer? _debounce;
  BudgetSuggestion? _result;
  bool _loading = false, _failed = false;
  RangeValues? _adjusted;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _days.dispose();
    super.dispose();
  }

  Future<void> _fetch() async {
    final category = _category;
    if (category == null) return;
    final days = int.tryParse(_days.text.trim());
    final request = ++_request;
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final r = await ref
          .read(jobsRepositoryProvider)
          .budget(
            category: category,
            level: _level,
            title: widget.seed?.title,
            skills: _skills.toList(),
            effortDays: days != null && days >= 1 && days <= 365 ? days : null,
          );
      if (!mounted || request != _request) return;
      setState(() {
        _result = r;
        _adjusted = null;
      });
    } catch (_) {
      if (mounted && request == _request) {
        setState(() {
          _result = null;
          _failed = true;
        });
      }
    } finally {
      if (mounted && request == _request) setState(() => _loading = false);
    }
  }

  void _changed(VoidCallback update) {
    setState(update);
    _fetch();
  }

  @override
  Widget build(BuildContext context) {
    final r = _result;
    // The slider moves in 100.000 ₫ steps around the suggested band.
    final lo = r == null ? 0.0 : (r.p25 * 0.8 / 100000).floorToDouble();
    final hi = r == null ? 1.0 : (r.p75 * 1.2 / 100000).ceilToDouble();
    final selected =
        _adjusted ??
        RangeValues(
          r == null ? 0 : r.p25 / 100000,
          r == null ? 1 : r.p75 / 100000,
        );
    return JobWorkspaceFrame(
      inbox: widget.inbox,
      title: tr('AI Suggest giá cho Job', 'AI job price suggestion'),
      subtitle: tr(
        'Nhập thông tin job để xem khoảng ngân sách phù hợp với phạm vi công việc',
        'Enter the job details to see a budget range that fits the scope',
      ),
      footer: JobAction(
        label: tr('Áp dụng ngân sách', 'Use this budget'),
        icon: Icons.arrow_forward_rounded,
        onPressed: r == null || _loading
            ? null
            : () {
                final JobBudget budget = (
                  minimum: (selected.start * 100000).round(),
                  maximum: (selected.end * 100000).round(),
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
              Text(
                tr('Thông tin job', 'Job details'),
                style: workspaceText(15, strong: true),
              ),
              const SizedBox(height: 9),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: _choice<JobCategory>(
                      const Key('pricing-category'),
                      tr('Danh mục', 'Category'),
                      _category,
                      {for (final c in JobCategory.values) c: c.label},
                      (v) => _changed(() => _category = v),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _choice<JobLevel>(
                      const Key('pricing-level'),
                      tr('Cấp độ', 'Level'),
                      _level,
                      {for (final l in JobLevel.values) l: l.label},
                      (v) => _changed(() => _level = v),
                      icon: Icons.bar_chart_rounded,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              JobFieldLabel(
                tr(
                  'Số ngày công (để trống: AI ước tính)',
                  'Work days (leave empty for an AI estimate)',
                ),
              ),
              TextField(
                key: const Key('pricing-days'),
                controller: _days,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                style: workspaceText(12, strong: true),
                decoration: JobsStyle.input(
                  context,
                  hint: tr('Ví dụ: 10', 'E.g. 10'),
                  prefix: const Icon(
                    Icons.schedule,
                    size: 18,
                    color: JobsStyle.blue,
                  ),
                ),
                onChanged: (_) {
                  _debounce?.cancel();
                  _debounce = Timer(const Duration(milliseconds: 400), _fetch);
                },
              ),
              const SizedBox(height: 8),
              JobFieldLabel(
                tr('Kỹ năng yêu cầu (tối đa 5)', 'Required skills (up to 5)'),
              ),
              Material(
                color: AppColors.surfaceSecondary,
                shape: RoundedRectangleBorder(
                  side: BorderSide(color: JobsStyle.line),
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
                              ? Text(
                                  tr('Chọn kỹ năng', 'Pick skills'),
                                  style: workspaceText(12),
                                )
                              : JobTags(labels: _skills.toList(), dense: true),
                        ),
                        Icon(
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
                            tr('Gợi ý từ AI', 'AI suggestion'),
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
                      tr(
                        'Đơn giá ngày (lương TopCV 2025–2026) nhân số ngày công',
                        'Day rate (TopCV salaries 2025–2026) times work days',
                      ),
                      style: workspaceText(11),
                    ),
                  ],
                ),
              ),
              JobPanel(
                child: _category == null
                    ? Text(
                        tr(
                          'Chọn danh mục để xem gợi ý.',
                          'Pick a category to see a suggestion.',
                        ),
                        style: workspaceText(12),
                      )
                    : _failed
                    ? Text(
                        tr(
                          'AI gợi ý giá đang không khả dụng. Bạn vẫn có thể tự nhập ngân sách.',
                          'AI price suggestion is unavailable. You can still enter a budget yourself.',
                        ),
                        style: workspaceText(12),
                      )
                    : r == null
                    ? const Center(child: CircularProgressIndicator())
                    : _suggestion(r, selected, lo, hi),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _suggestion(
    BudgetSuggestion r,
    RangeValues selected,
    double lo,
    double hi,
  ) {
    final start = (selected.start * 100000).round();
    final end = (selected.end * 100000).round();
    return Column(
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
                    tr('Khoảng ngân sách đề xuất', 'Suggested budget range'),
                    style: workspaceText(12),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _millionsRange(start, end),
                    style: JobsStyle.text(22, weight: FontWeight.w800),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 5),
            Flexible(
              child: WorkspaceBadge(
                r.confidence == 'medium'
                    ? tr('Độ tin cậy: trung bình', 'Confidence: medium')
                    : tr('Độ tin cậy: thấp', 'Confidence: low'),
              ),
            ),
          ],
        ),
        RangeSlider(
          min: lo,
          max: hi,
          divisions: (hi - lo).round().clamp(1, 1000),
          values: RangeValues(
            selected.start.clamp(lo, hi),
            selected.end.clamp(lo, hi),
          ),
          labels: RangeLabels(millions(start), millions(end)),
          semanticFormatterCallback: (v) => millions((v * 100000).round()),
          onChanged: (v) => setState(() => _adjusted = v),
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(millions((lo * 100000).round()), style: workspaceText(10)),
            Text(millions((hi * 100000).round()), style: workspaceText(10)),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: _PricingMetric(
                Icons.schedule,
                tr('Ngày công ước tính', 'Estimated work days'),
                tr('${r.effortDays} ngày', '${r.effortDays} days'),
              ),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: _PricingMetric(
                Icons.bar_chart_rounded,
                tr('Mức giá tham chiếu', 'Reference price'),
                millions(r.p50),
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
                  tr('Cách tính', 'How it is calculated'),
                  style: workspaceText(12, strong: true),
                ),
                const SizedBox(height: 5),
                WorkspaceMeta(
                  Icons.check_rounded,
                  tr(
                    'Đơn giá ngày ${formatVnd(r.dayRateLo)} – ${formatVnd(r.dayRateHi)}',
                    'Day rate ${formatVnd(r.dayRateLo)} – ${formatVnd(r.dayRateHi)}',
                  ),
                ),
                const SizedBox(height: 3),
                WorkspaceMeta(
                  Icons.check_rounded,
                  tr(
                    'Nhân với ${r.effortDays} ngày công',
                    'Times ${r.effortDays} work days',
                  ),
                ),
                const SizedBox(height: 3),
                WorkspaceMeta(
                  Icons.check_rounded,
                  tr(
                    '${_skills.length} kỹ năng trong phạm vi công việc',
                    '${_skills.length} skills in scope',
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _choice<T>(
    Key key,
    String label,
    T? value,
    Map<T, String> options,
    ValueChanged<T> update, {
    IconData? icon,
  }) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      JobFieldLabel(label),
      DropdownButtonFormField<T>(
        key: key,
        initialValue: value,
        isExpanded: true,
        hint: Text(tr('Chọn', 'Select'), style: workspaceText(12)),
        style: workspaceText(12, strong: true),
        decoration: JobsStyle.input(
          context,
          prefix: icon == null
              ? null
              : Icon(icon, size: 18, color: JobsStyle.blue),
        ),
        items: [
          for (final e in options.entries)
            DropdownMenuItem(
              value: e.key,
              child: Text(e.value, overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (v) {
          if (v != null) update(v);
        },
      ),
    ],
  );

  Future<void> _chooseSkills() async {
    final draft = _skills.toSet();
    final options = {..._skillOptions, ..._skills}.toList();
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
                  tr(
                    'Kỹ năng yêu cầu (${draft.length}/5)',
                    'Required skills (${draft.length}/5)',
                  ),
                  style: workspaceText(16, strong: true),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final skill in options)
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
                  label: tr('Lưu kỹ năng', 'Save skills'),
                  onPressed: () => Navigator.pop(sheetContext, draft),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (!mounted || selected == null) return;
    _changed(
      () => _skills
        ..clear()
        ..addAll(selected),
    );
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
