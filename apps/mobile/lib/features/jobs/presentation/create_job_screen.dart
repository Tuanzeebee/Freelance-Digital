import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/media/open_file.dart';
import '../../../shared/widgets/async_view.dart';
import '../../billing/presentation/ai_confirm_sheet.dart';
import '../data/job_catalog.dart';
import '../data/job_draft.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'job_pricing_screen.dart';
import 'widgets/job_attachments.dart';
import 'widgets/job_tag_picker.dart';
import 'widgets/jobs_ui.dart';
import '../../../core/config/app_prefs.dart';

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
      loading: () => JobsPage(
        title: tr('Sửa job', 'Edit job'),
        subtitle: '',
        children: const [
          Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          ),
        ],
      ),
      error: (_, _) => JobsPage(
        title: tr('Sửa job', 'Edit job'),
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
  bool _aiRunning = false;
  late final JobDraft _start = widget.view == null
      ? const JobDraft()
      : JobDraft.fromJob(widget.view!.job);
  late final _title = TextEditingController(text: _start.title);
  late final _description = TextEditingController(text: _start.description);
  late List<String> _deliverables = _start.deliverableList;
  late final _audience = TextEditingController(text: _start.audience);
  late final _figma = TextEditingController(text: _start.figma);
  late final _minimum = TextEditingController(text: _start.budgetMin);
  late final _maximum = TextEditingController(text: _start.budgetMax);
  late final _days = TextEditingController(text: _start.days);
  late final _deadline = TextEditingController(text: _start.deadline);
  late final _summary = TextEditingController(text: _start.summary);
  late final _penalty = TextEditingController(text: _start.ndaPenalty);
  late JobCategory? _category = _start.category;
  late ProjectType _projectType = _start.projectType;
  late JobLevel _level = _start.level;
  late List<String> _skills = [..._start.skills];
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
      _audience,
      _figma,
      _minimum,
      _maximum,
      _days,
      _deadline,
      _summary,
      _penalty,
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
    deliverables: _deliverables.join('\n'),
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
    if (id != null && mounted) _say(tr('Đã lưu nháp.', 'Draft saved.'));
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    final errors = _draft.validate(DateTime.now());
    setState(() => _errors = errors);
    if (errors.isNotEmpty) {
      _say(
        tr(
          'Kiểm tra lại các mục được đánh dấu.',
          'Check the highlighted fields.',
        ),
      );
      return;
    }
    setState(() => _busy = true);
    try {
      final id = await _save();
      if (id == null || !mounted) return;
      if (_open) {
        _say(tr('Đã lưu thay đổi.', 'Changes saved.'));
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
      _say(tr('Đã đăng job.', 'Job posted.'));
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
        title: Text(tr('Xác nhận NDA', 'Confirm NDA')),
        content: Text(terms.text),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: Text(tr('Hủy', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(tr('Xác nhận và đăng', 'Confirm and post')),
          ),
        ],
      ),
    );
    return ok == true ? terms.ndaHash : null;
  }

  Future<void> _attach() async {
    if (_files.length >= JobLimits.maxAttachments) {
      _say(
        tr(
          'Mỗi job tối đa ${JobLimits.maxAttachments} tệp đính kèm.',
          'Each job can have up to ${JobLimits.maxAttachments} attachments.',
        ),
      );
      return;
    }
    if (_jobId == null) {
      if (_draft.validateDraft().isNotEmpty) {
        _say(
          tr(
            'Nhập tiêu đề (tối thiểu 10 ký tự) trước khi đính kèm.',
            'Enter a title (at least 10 characters) before attaching files.',
          ),
        );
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
          _say(
            tr('${f.name} lớn hơn 50 MB.', '${f.name} is larger than 50 MB.'),
          );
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

  /// The calendar offers only what publishing accepts (after today, within
  /// a year, Vietnam time); a picked date also sets the days from today,
  /// which the client can still change.
  Future<void> _pickDeadline() async {
    final now = DateTime.now();
    DateTime local(DateTime d) => DateTime(d.year, d.month, d.day);
    final first = vnToday(now).add(const Duration(days: 1));
    final last = vnToday(now).add(const Duration(days: JobLimits.maxDays));
    final current = parseDay(_deadline.text);
    final picked = await showDatePicker(
      context: context,
      firstDate: local(first),
      lastDate: local(last),
      initialDate:
          current == null || current.isBefore(first) || current.isAfter(last)
          ? local(first)
          : local(current),
    );
    if (picked == null || !mounted) return;
    final due = DateTime.utc(picked.year, picked.month, picked.day);
    setState(() {
      _deadline.text = formatDate(due);
      _days.text = '${daysUntil(due, now)}';
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final gap = SizedBox(height: 12 * s);
    final editing = widget.view != null;
    return JobsPage(
      title: editing
          ? tr('Sửa job', 'Edit job')
          : tr('Đăng job mới', 'Post a new job'),
      subtitle: editing
          ? widget.view!.job.title
          : tr(
              'Tìm kiếm freelancer phù hợp cho dự án của bạn',
              'Find the right freelancer for your project',
            ),
      action: JobAction(
        key: const Key('job-primary-action'),
        label: _open
            ? tr('Lưu thay đổi', 'Save changes')
            : tr('Đăng job', 'Post job'),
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
                  tr('Tiêu đề job', 'Job title'),
                  required: true,
                  counter: '${_title.text.runes.length}/120',
                ),
                _input(_title, 'title', key: const Key('job-title'), max: 120),
                gap,
                JobFieldLabel(tr('Danh mục', 'Category'), required: true),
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
                          JobFieldLabel(
                            tr('Loại dự án', 'Project type'),
                            required: true,
                          ),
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
                          JobFieldLabel(tr('Cấp độ', 'Level'), required: true),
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
                  tr('Kỹ năng yêu cầu', 'Required skills'),
                  required: true,
                  counter: '${_skills.length}/15',
                ),
                JobTagPicker(
                  fieldKey: const Key('job-skill'),
                  values: _skills,
                  catalog: jobSkillCatalog,
                  onChanged: (v) => setState(() => _skills = v),
                  hint: tr(
                    'Nhập kỹ năng hoặc bấm + để chọn',
                    'Type a skill or tap + to pick',
                  ),
                  pickTooltip: tr('Chọn kỹ năng', 'Pick skills'),
                  max: 15,
                  maxLength: 50,
                  errorText: _errors['skills'],
                ),
                gap,
                JobFieldLabel(
                  tr('Mô tả dự án', 'Project description'),
                  required: true,
                  counter: '${_description.text.runes.length}/5000',
                ),
                _input(
                  _description,
                  'description',
                  key: const Key('job-description'),
                  lines: 4,
                  max: 5000,
                  enabled: !_aiRunning,
                ),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: AiOptimizeButton(
                    action: 'job_brief_optimize',
                    controller: _description,
                    onBusy: (busy) => setState(() => _aiRunning = busy),
                    onApplied: () => setState(() {}),
                  ),
                ),
                gap,
                JobFieldLabel(
                  tr('Sản phẩm bàn giao', 'Deliverables'),
                  required: true,
                  counter: '${_deliverables.length}/10',
                ),
                JobTagPicker(
                  fieldKey: const Key('job-deliverables'),
                  values: _deliverables,
                  catalog: jobDeliverableCatalog,
                  onChanged: (v) => setState(() => _deliverables = v),
                  hint: tr(
                    'Nhập sản phẩm hoặc bấm + để chọn',
                    'Type a deliverable or tap + to pick',
                  ),
                  pickTooltip: tr(
                    'Chọn sản phẩm bàn giao',
                    'Pick deliverables',
                  ),
                  max: 10,
                  maxLength: 200,
                  errorText: _errors['deliverables'],
                ),
                gap,
                JobFieldLabel(tr('Đối tượng người dùng', 'Target users')),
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
                JobFieldLabel(
                  tr('Ngân sách dự kiến (VND)', 'Expected budget (VND)'),
                  required: true,
                ),
                Wrap(
                  spacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    for (final (fixed, label) in [
                      (false, tr('Khoảng', 'Range')),
                      (true, tr('Cố định', 'Fixed')),
                    ])
                      ChoiceChip(
                        label: Text(label),
                        selected: _fixed == fixed,
                        onSelected: (_) => setState(() => _fixed = fixed),
                      ),
                    TextButton.icon(
                      onPressed: _suggestBudget,
                      icon: const Icon(Icons.auto_awesome_rounded, size: 16),
                      label: Text(tr('AI gợi ý giá', 'AI price suggestion')),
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
                        hint: _fixed
                            ? tr('Ngân sách', 'Budget')
                            : tr('Tối thiểu', 'Minimum'),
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
                          hint: tr('Tối đa', 'Maximum'),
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
                          JobFieldLabel(
                            tr('Số ngày thực hiện', 'Days to complete'),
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
                          JobFieldLabel(
                            tr('Hạn chót', 'Deadline'),
                            required: true,
                          ),
                          TextField(
                            key: const Key('job-deadline'),
                            controller: _deadline,
                            readOnly: true,
                            onTap: _pickDeadline,
                            style: JobsStyle.text(12.5, color: JobsStyle.muted),
                            decoration:
                                JobsStyle.input(
                                  context,
                                  hint: tr('Chọn ngày', 'Pick a date'),
                                  suffix: Icon(
                                    Icons.calendar_month_outlined,
                                    size: 18,
                                    color: JobsStyle.muted,
                                  ),
                                ).copyWith(
                                  errorText: _errors['deadline'],
                                  errorMaxLines: 3,
                                ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                gap,
                JobFieldLabel(
                  tr('Chế độ hiển thị', 'Visibility'),
                  required: true,
                ),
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
                      tr(
                        'Freelancer không thấy tên bạn cho tới khi có hợp đồng.',
                        'Freelancers do not see your name until there is a contract.',
                      ),
                      style: JobsStyle.text(11, color: JobsStyle.muted),
                    ),
                  ),
                if (_visibility == JobVisibility.nda) ..._ndaFields(gap),
                gap,
                JobFieldLabel(
                  tr('Tài liệu đính kèm (tùy chọn)', 'Attachments (optional)'),
                ),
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
                                  tr('Chọn file', 'Choose file'),
                                  style: JobsStyle.text(
                                    11.5,
                                    color: JobsStyle.blue,
                                  ),
                                ),
                                SizedBox(height: 3 * s),
                                Text(
                                  tr(
                                    'PDF, DOCX, PNG, JPG, WEBP, ZIP · tối đa 50 MB, 10 tệp',
                                    'PDF, DOCX, PNG, JPG, WEBP, ZIP · up to 50 MB, 10 files',
                                  ),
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
                    label: tr('Lưu nháp', 'Save draft'),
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
        tr('Tóm tắt công khai', 'Public summary'),
        required: true,
        counter: '${_summary.text.runes.length}/${JobLimits.maxSummary}',
      ),
      _input(
        _summary,
        'summary',
        key: const Key('job-summary'),
        lines: 2,
        max: JobLimits.maxSummary,
        hint: tr(
          'Người chưa ký NDA chỉ thấy phần này',
          'People who have not signed the NDA only see this part',
        ),
      ),
    ];
    if (_start.ndaFile) {
      return [
        ...summary,
        gap,
        Text(
          tr(
            'NDA của job là file PDF tải lên trên web. Sửa NDA trên web.',
            'The job\'s NDA is a PDF uploaded on the web. Edit the NDA on the web.',
          ),
          style: JobsStyle.text(11.5, color: JobsStyle.muted),
        ),
      ];
    }
    return [
      ...summary,
      gap,
      JobFieldLabel(tr('Mẫu NDA', 'NDA template'), required: true),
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
      JobFieldLabel(
        tr('Phí phạt khi vi phạm (VND)', 'Breach penalty (VND)'),
        required: true,
      ),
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
        : lines > 1
        ? TextInputType.multiline
        : TextInputType.text,
    inputFormatters: [
      if (money) FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
      if (digits) FilteringTextInputFormatter.digitsOnly,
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
    hint: Text(
      tr('Chọn', 'Select'),
      style: JobsStyle.text(12, color: JobsStyle.muted),
    ),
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
    icon: Icon(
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
