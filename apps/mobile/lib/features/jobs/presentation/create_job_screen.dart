import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/media/open_file.dart';
import '../../../shared/widgets/async_view.dart';
import '../data/job_draft.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'job_pricing_screen.dart';
import 'widgets/job_attachments.dart';
import 'widgets/jobs_ui.dart';

/// Brief files job-service accepts (web `ATTACH_ACCEPT`).
const attachExtensions = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'docx', 'zip'];

/// Server field → form field, for VALIDATION_ERROR details.
const _serverFields = {
  'title': 'title',
  'category': 'category',
  'skills': 'skills',
  'description': 'description',
  'deliverables': 'deliverables',
  'target_audience': 'audience',
  'figma_url': 'figma',
  'budget_min_vnd': 'budgetMin',
  'budget_max_vnd': 'budgetMax',
  'duration_days': 'days',
  'deadline': 'deadline',
  'summary': 'summary',
  'nda_template': 'ndaTemplate',
  'nda_penalty_vnd': 'ndaPenalty',
};

/// Posts a new job, or edits [jobId] (a draft or an open job). T1–T3, X7, X8.
class CreateJobScreen extends ConsumerWidget {
  const CreateJobScreen({super.key, this.jobId, this.initialBudget});
  final String? jobId;
  final JobBudget? initialBudget;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final id = jobId;
    if (id == null) return _JobForm(initialBudget: initialBudget);
    final view = ref.watch(jobViewProvider(id));
    return view.when(
      data: (v) => _JobForm(view: v),
      loading: () => const JobsPage(
        title: 'Sửa job',
        subtitle: '',
        children: [
          Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          ),
        ],
      ),
      error: (_, _) => JobsPage(
        title: 'Sửa job',
        subtitle: '',
        children: [
          AsyncView(
            value: view,
            onRetry: () => ref.invalidate(jobViewProvider(id)),
            data: (_) => const SizedBox(),
          ),
        ],
      ),
    );
  }
}

class _JobForm extends ConsumerStatefulWidget {
  const _JobForm({this.view, this.initialBudget});
  final JobView? view;
  final JobBudget? initialBudget;

  @override
  ConsumerState<_JobForm> createState() => _JobFormState();
}

class _JobFormState extends ConsumerState<_JobForm> {
  late final JobDraft _start = widget.view == null
      ? const JobDraft()
      : JobDraft.fromJob(widget.view!.job);
  late final _title = TextEditingController(text: _start.title);
  late final _description = TextEditingController(text: _start.description);
  late final _deliverables = TextEditingController(text: _start.deliverables);
  late final _audience = TextEditingController(text: _start.audience);
  late final _figma = TextEditingController(text: _start.figma);
  late final _minimum = TextEditingController(text: _start.budgetMin);
  late final _maximum = TextEditingController(text: _start.budgetMax);
  late final _days = TextEditingController(text: _start.days);
  late final _deadline = TextEditingController(text: _start.deadline);
  late final _summary = TextEditingController(text: _start.summary);
  late final _penalty = TextEditingController(text: _start.ndaPenalty);
  final _skillSearch = TextEditingController();
  late JobCategory? _category = _start.category;
  late ProjectType _projectType = _start.projectType;
  late JobLevel _level = _start.level;
  late final List<String> _skills = [..._start.skills];
  late bool _fixed = _start.fixed;
  late JobVisibility _visibility = _start.visibility;
  late String _ndaTemplate = _start.ndaTemplate;
  late final List<Attachment> _files = [
    ...?widget.view?.attachments.where((a) => a.purpose == 'brief'),
  ];

  /// Set once the job exists on the server (a saved draft, or the edited job).
  late String? _jobId = widget.view?.job.id;
  late final JobStatus _status = widget.view?.job.status ?? JobStatus.draft;
  Map<String, String> _errors = const {};
  bool _busy = false;

  bool get _open => _status == JobStatus.open;

  @override
  void initState() {
    super.initState();
    if (widget.initialBudget case final b?) _setBudget(b);
  }

  @override
  void dispose() {
    for (final c in [
      _title,
      _description,
      _deliverables,
      _audience,
      _figma,
      _minimum,
      _maximum,
      _days,
      _deadline,
      _summary,
      _penalty,
      _skillSearch,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  JobDraft get _draft => JobDraft(
    title: _title.text,
    category: _category,
    projectType: _projectType,
    level: _level,
    skills: _skills,
    description: _description.text,
    deliverables: _deliverables.text,
    audience: _audience.text,
    figma: _figma.text,
    fixed: _fixed,
    budgetMin: _minimum.text,
    budgetMax: _maximum.text,
    days: _days.text,
    deadline: _deadline.text,
    visibility: _visibility,
    summary: _summary.text,
    ndaTemplate: _ndaTemplate,
    ndaPenalty: _penalty.text,
    ndaMode: _start.ndaMode,
    ndaFileId: _start.ndaFileId,
    ndaArticles: _start.ndaArticles,
    effortDays: _start.effortDays,
  );

  void _setBudget(JobBudget b) {
    _fixed = false;
    _minimum.text = _groupDots(b.minimum);
    _maximum.text = _groupDots(b.maximum);
  }

  static String _groupDots(int v) => v.toString().replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => '.',
  );

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  List<NdaArticle> get _articles =>
      ref
          .read(ndaTemplatesProvider)
          .value
          ?.where((t) => t.code == _ndaTemplate)
          .firstOrNull
          ?.articles ??
      const [];

  /// Creates the draft or updates the job; returns its id, or null after
  /// showing the server's complaint.
  Future<String?> _save() async {
    final repo = ref.read(jobsRepositoryProvider);
    // The saved articles go back unchanged unless another template is chosen.
    final input = _draft.toInput(
      articles:
          _ndaTemplate == _start.ndaTemplate && _start.ndaArticles.isNotEmpty
          ? null
          : _articles,
    );
    try {
      final id = _jobId;
      final job = id == null
          ? await repo.create(input)
          : await repo.update(id, input);
      _jobId = job.id;
      ref
        ..invalidate(myJobsProvider)
        ..invalidate(jobStatsProvider)
        ..invalidate(jobViewProvider(job.id));
      return job.id;
    } on ApiException catch (e) {
      if (!mounted) return null;
      setState(
        () => _errors = {
          for (final f in e.fields.entries)
            _serverFields[f.key] ?? f.key: f.value,
        },
      );
      _say(e.message);
      return null;
    }
  }

  Future<void> _saveDraft() async {
    FocusScope.of(context).unfocus();
    final errors = _draft.validateDraft();
    setState(() => _errors = errors);
    if (errors.isNotEmpty) return;
    setState(() => _busy = true);
    final id = await _save();
    if (mounted) setState(() => _busy = false);
    if (id != null && mounted) _say('Đã lưu nháp.');
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    final errors = _draft.validate(DateTime.now());
    setState(() => _errors = errors);
    if (errors.isNotEmpty) {
      _say('Kiểm tra lại các mục được đánh dấu.');
      return;
    }
    setState(() => _busy = true);
    try {
      final id = await _save();
      if (id == null || !mounted) return;
      if (_open) {
        _say('Đã lưu thay đổi.');
        return;
      }
      String? hash;
      if (_draft.isNda) {
        hash = await _confirmNda(id);
        if (hash == null) return;
      }
      await ref.read(jobsRepositoryProvider).publish(id, ndaHash: hash);
      ref
        ..invalidate(myJobsProvider)
        ..invalidate(jobStatsProvider);
      if (!mounted) return;
      _say('Đã đăng job.');
      context.pushReplacement(RouteNames.jobMatchingFor(id));
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Shows the NDA the server will hash; its hash once the client confirms.
  Future<String?> _confirmNda(String id) async {
    final terms = await ref.read(jobsRepositoryProvider).nda(id);
    if (!mounted) return null;
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        scrollable: true,
        title: const Text('Xác nhận NDA'),
        content: Text(terms.text),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: const Text('Xác nhận và đăng'),
          ),
        ],
      ),
    );
    return ok == true ? terms.ndaHash : null;
  }

  Future<void> _attach() async {
    if (_files.length >= JobLimits.maxAttachments) {
      _say('Mỗi job tối đa ${JobLimits.maxAttachments} tệp đính kèm.');
      return;
    }
    if (_jobId == null) {
      if (_draft.validateDraft().isNotEmpty) {
        _say('Nhập tiêu đề (tối thiểu 10 ký tự) trước khi đính kèm.');
        return;
      }
      if (await _save() == null) return;
    }
    final picked = await ref.read(pickFilesProvider)(
      extensions: attachExtensions,
    );
    final id = _jobId;
    if (picked.isEmpty || id == null || !mounted) return;
    setState(() => _busy = true);
    try {
      for (final f in picked.take(JobLimits.maxAttachments - _files.length)) {
        if (f.bytes.length > JobLimits.maxAttachmentBytes) {
          _say('${f.name} lớn hơn 50 MB.');
          continue;
        }
        final a = await ref
            .read(jobsRepositoryProvider)
            .uploadAttachment(id, f.name, f.bytes);
        if (mounted) setState(() => _files.add(a));
      }
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _removeFile(Attachment a) async {
    final id = _jobId;
    if (id == null) return;
    try {
      await ref.read(jobsRepositoryProvider).deleteAttachment(id, a.id);
      if (mounted) setState(() => _files.remove(a));
    } catch (e) {
      if (mounted) _say(errorText(e));
    }
  }

  Future<void> _suggestBudget() async {
    final JobPricingSeed seed = (
      category: _category,
      level: _level,
      title: _title.text.trim(),
      skills: List.of(_skills),
    );
    final budget = await context.push<JobBudget>(
      Uri(
        path: RouteNames.jobPricing,
        queryParameters: {'draft': '1'},
      ).toString(),
      extra: seed,
    );
    if (!mounted || budget == null) return;
    setState(() => _setBudget(budget));
  }

  void _addSkill() {
    final skill = _skillSearch.text.trim();
    if (skill.isNotEmpty &&
        skill.runes.length <= 50 &&
        _skills.length < 15 &&
        !_skills.any((s) => s.toLowerCase() == skill.toLowerCase())) {
      setState(() => _skills.add(skill));
      _skillSearch.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final gap = SizedBox(height: 12 * s);
    final editing = widget.view != null;
    return JobsPage(
      title: editing ? 'Sửa job' : 'Đăng job mới',
      subtitle: editing
          ? widget.view!.job.title
          : 'Tìm kiếm freelancer phù hợp cho dự án của bạn',
      action: JobAction(
        key: const Key('job-primary-action'),
        label: _open ? 'Lưu thay đổi' : 'Đăng job',
        icon: _open ? Icons.save_outlined : Icons.send_outlined,
        onPressed: _busy ? null : _submit,
      ),
      children: [
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 10 * s),
          child: JobPanel(
            padding: 14,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                JobFieldLabel(
                  'Tiêu đề job',
                  required: true,
                  counter: '${_title.text.runes.length}/120',
                ),
                _input(_title, 'title', key: const Key('job-title'), max: 120),
                gap,
                const JobFieldLabel('Danh mục', required: true),
                _select<JobCategory>(
                  const Key('job-category'),
                  'category',
                  _category,
                  {for (final c in JobCategory.values) c: c.label},
                  (v) => setState(() => _category = v),
                  icon: Icons.view_in_ar_outlined,
                ),
                gap,
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const JobFieldLabel('Loại dự án', required: true),
                          _select<ProjectType>(
                            const Key('job-project-type'),
                            'projectType',
                            _projectType,
                            {for (final t in ProjectType.values) t: t.label},
                            (v) => setState(() => _projectType = v),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(width: 8 * s),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const JobFieldLabel('Cấp độ', required: true),
                          _select<JobLevel>(
                            const Key('job-level'),
                            'level',
                            _level,
                            {for (final l in JobLevel.values) l: l.label},
                            (v) => setState(() => _level = v),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                gap,
                JobFieldLabel(
                  'Kỹ năng yêu cầu',
                  required: true,
                  counter: '${_skills.length}/15',
                ),
                TextField(
                  key: const Key('job-skill'),
                  controller: _skillSearch,
                  style: JobsStyle.text(12.5),
                  decoration: JobsStyle.input(
                    context,
                    hint: 'Tìm hoặc chọn kỹ năng...',
                    prefix: const Icon(
                      Icons.search_rounded,
                      size: 18,
                      color: JobsStyle.muted,
                    ),
                    suffix: IconButton(
                      tooltip: 'Thêm kỹ năng',
                      icon: const Icon(Icons.add_rounded, size: 18),
                      onPressed: _addSkill,
                    ),
                  ).copyWith(errorText: _errors['skills']),
                  onSubmitted: (_) => _addSkill(),
                ),
                SizedBox(height: 7 * s),
                JobTags(
                  labels: _skills,
                  onRemove: (skill) => setState(() => _skills.remove(skill)),
                ),
                gap,
                JobFieldLabel(
                  'Mô tả dự án',
                  required: true,
                  counter: '${_description.text.runes.length}/5000',
                ),
                _input(
                  _description,
                  'description',
                  key: const Key('job-description'),
                  lines: 4,
                  max: 5000,
                ),
                gap,
                const JobFieldLabel('Sản phẩm bàn giao', required: true),
                _input(
                  _deliverables,
                  'deliverables',
                  key: const Key('job-deliverables'),
                  lines: 3,
                  hint: 'Mỗi dòng một sản phẩm (tối đa 10)',
                ),
                gap,
                const JobFieldLabel('Đối tượng người dùng'),
                _input(
                  _audience,
                  'audience',
                  key: const Key('job-audience'),
                  max: 300,
                ),
                gap,
                const JobFieldLabel('Link Figma'),
                _input(
                  _figma,
                  'figma',
                  key: const Key('job-figma'),
                  hint: 'https://www.figma.com/design/…',
                ),
                gap,
                const JobFieldLabel('Ngân sách dự kiến (VND)', required: true),
                Wrap(
                  spacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    for (final (fixed, label) in const [
                      (false, 'Khoảng'),
                      (true, 'Cố định'),
                    ])
                      ChoiceChip(
                        label: Text(label),
                        selected: _fixed == fixed,
                        onSelected: (_) => setState(() => _fixed = fixed),
                      ),
                    TextButton.icon(
                      onPressed: _suggestBudget,
                      icon: const Icon(Icons.auto_awesome_rounded, size: 16),
                      label: const Text('AI gợi ý giá'),
                    ),
                  ],
                ),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: _input(
                        _minimum,
                        'budgetMin',
                        key: const Key('budget-min'),
                        money: true,
                        hint: _fixed ? 'Ngân sách' : 'Tối thiểu',
                      ),
                    ),
                    if (!_fixed) ...[
                      Padding(
                        padding: EdgeInsets.symmetric(
                          horizontal: 5 * s,
                          vertical: 10 * s,
                        ),
                        child: Text('–', style: JobsStyle.text(13)),
                      ),
                      Expanded(
                        child: _input(
                          _maximum,
                          'budgetMax',
                          key: const Key('budget-max'),
                          money: true,
                          hint: 'Tối đa',
                        ),
                      ),
                    ],
                  ],
                ),
                gap,
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const JobFieldLabel(
                            'Số ngày thực hiện',
                            required: true,
                          ),
                          _input(
                            _days,
                            'days',
                            key: const Key('job-days'),
                            digits: true,
                            hint: '1–365',
                          ),
                        ],
                      ),
                    ),
                    SizedBox(width: 8 * s),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const JobFieldLabel('Hạn chót', required: true),
                          _input(
                            _deadline,
                            'deadline',
                            key: const Key('job-deadline'),
                            hint: 'dd/mm/yyyy',
                            date: true,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                gap,
                const JobFieldLabel('Chế độ hiển thị', required: true),
                _select<JobVisibility>(
                  const Key('job-visibility'),
                  'visibility',
                  _visibility,
                  {for (final v in JobVisibility.values) v: v.label},
                  // A published job's visibility is fixed (ADR-012).
                  _open ? null : (v) => setState(() => _visibility = v),
                  icon: Icons.visibility_outlined,
                ),
                if (_visibility == JobVisibility.anonymous)
                  Padding(
                    padding: const EdgeInsets.only(top: 5),
                    child: Text(
                      'Freelancer không thấy tên bạn cho tới khi có hợp đồng.',
                      style: JobsStyle.text(11, color: JobsStyle.muted),
                    ),
                  ),
                if (_visibility == JobVisibility.nda) ..._ndaFields(gap),
                gap,
                const JobFieldLabel('Tài liệu đính kèm (tùy chọn)'),
                InkWell(
                  key: const Key('job-attach'),
                  onTap: _busy ? null : _attach,
                  borderRadius: BorderRadius.circular(8),
                  child: CustomPaint(
                    painter: _DashedBorder(),
                    child: Padding(
                      padding: EdgeInsets.symmetric(
                        horizontal: 12 * s,
                        vertical: 11 * s,
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            Icons.cloud_upload_outlined,
                            color: JobsStyle.blue,
                            size: 21 * s,
                          ),
                          SizedBox(width: 12 * s),
                          Flexible(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Chọn file',
                                  style: JobsStyle.text(
                                    11.5,
                                    color: JobsStyle.blue,
                                  ),
                                ),
                                SizedBox(height: 3 * s),
                                Text(
                                  'PDF, DOCX, PNG, JPG, WEBP, ZIP · tối đa 50 MB, 10 tệp',
                                  style: JobsStyle.text(
                                    10,
                                    color: JobsStyle.muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                if (_files.isNotEmpty && _jobId != null)
                  JobAttachments(
                    jobId: _jobId!,
                    attachments: _files,
                    onDelete: _removeFile,
                  ),
                if (!_open) ...[
                  gap,
                  JobAction(
                    key: const Key('job-save-draft'),
                    label: 'Lưu nháp',
                    outlined: true,
                    icon: Icons.save_outlined,
                    onPressed: _busy ? null : _saveDraft,
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  List<Widget> _ndaFields(Widget gap) {
    final templates = ref.watch(ndaTemplatesProvider);
    final summary = [
      gap,
      JobFieldLabel(
        'Tóm tắt công khai',
        required: true,
        counter: '${_summary.text.runes.length}/${JobLimits.maxSummary}',
      ),
      _input(
        _summary,
        'summary',
        key: const Key('job-summary'),
        lines: 2,
        max: JobLimits.maxSummary,
        hint: 'Người chưa ký NDA chỉ thấy phần này',
      ),
    ];
    if (_start.ndaFile) {
      return [
        ...summary,
        gap,
        Text(
          'NDA của job là file PDF tải lên trên web. Sửa NDA trên web.',
          style: JobsStyle.text(11.5, color: JobsStyle.muted),
        ),
      ];
    }
    return [
      ...summary,
      gap,
      const JobFieldLabel('Mẫu NDA', required: true),
      AsyncView(
        value: templates,
        onRetry: () => ref.invalidate(ndaTemplatesProvider),
        data: (list) => _select<String>(
          const Key('job-nda-template'),
          'ndaTemplate',
          _ndaTemplate.isEmpty ? null : _ndaTemplate,
          {for (final t in list) t.code: t.name},
          _open ? null : (v) => setState(() => _ndaTemplate = v),
        ),
      ),
      gap,
      const JobFieldLabel('Phí phạt khi vi phạm (VND)', required: true),
      _input(
        _penalty,
        'ndaPenalty',
        key: const Key('job-nda-penalty'),
        money: true,
        enabled: !_open,
      ),
    ];
  }

  Widget _input(
    TextEditingController controller,
    String field, {
    Key? key,
    int lines = 1,
    int? max,
    bool money = false,
    bool digits = false,
    bool date = false,
    bool enabled = true,
    String? hint,
  }) => TextField(
    key: key,
    controller: controller,
    enabled: enabled,
    maxLines: lines,
    maxLength: max,
    keyboardType: money || digits
        ? TextInputType.number
        : date
        ? TextInputType.datetime
        : lines > 1
        ? TextInputType.multiline
        : TextInputType.text,
    inputFormatters: [
      if (money) FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
      if (digits) FilteringTextInputFormatter.digitsOnly,
      if (date) FilteringTextInputFormatter.allow(RegExp(r'[0-9/]')),
    ],
    style: JobsStyle.text(12.5, color: JobsStyle.muted),
    decoration: JobsStyle.input(
      context,
      hint: hint,
    ).copyWith(counterText: '', errorText: _errors[field], errorMaxLines: 3),
    onChanged: (_) => setState(() {}),
  );

  Widget _select<T>(
    Key key,
    String field,
    T? value,
    Map<T, String> options,
    ValueChanged<T>? changed, {
    IconData? icon,
  }) => DropdownButtonFormField<T>(
    key: key,
    initialValue: value,
    isExpanded: true,
    hint: Text('Chọn', style: JobsStyle.text(12, color: JobsStyle.muted)),
    style: JobsStyle.text(12, color: JobsStyle.muted),
    decoration:
        JobsStyle.input(
          context,
          prefix: icon == null
              ? null
              : Icon(icon, size: 18, color: JobsStyle.blue),
        ).copyWith(
          errorText: _errors[field],
          contentPadding: EdgeInsets.symmetric(
            horizontal: 8 * JobsStyle.scale(context),
            vertical: 8 * JobsStyle.scale(context),
          ),
        ),
    icon: const Icon(
      Icons.keyboard_arrow_down_rounded,
      size: 16,
      color: JobsStyle.muted,
    ),
    items: [
      for (final e in options.entries)
        DropdownMenuItem(
          value: e.key,
          child: Text(e.value, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: changed == null
        ? null
        : (v) {
            if (v != null) changed(v);
          },
  );
}

class _DashedBorder extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..addRRect(
        RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(8)),
      );
    final paint = Paint()
      ..color = const Color(0xFFB6C8E6)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    for (final metric in path.computeMetrics()) {
      for (double distance = 0; distance < metric.length; distance += 7) {
        canvas.drawPath(metric.extractPath(distance, distance + 4), paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
