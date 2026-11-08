import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/router/route_names.dart';
import '../data/job_preview.dart';
import '../data/job_workspace_preview.dart';
import 'widgets/jobs_ui.dart';

class CreateJobScreen extends StatefulWidget {
  const CreateJobScreen({super.key, this.workspace, this.initialBudget});
  final JobWorkspacePreview? workspace;
  final JobBudget? initialBudget;
  @override
  State<CreateJobScreen> createState() => _CreateJobScreenState();
}

class _CreateJobScreenState extends State<CreateJobScreen> {
  final _form = GlobalKey<FormState>();
  final _title =
      TextEditingController(text: 'Xây dựng dApp staking trên Ethereum');
  final _minimum = TextEditingController(text: '2,000');
  final _maximum = TextEditingController(text: '5,000');
  final _description = TextEditingController(
      text:
          'Chúng tôi cần xây dựng một dApp staking trên Ethereum với giao diện hiện đại, bảo mật cao và tích hợp ví Web3. Ưu tiên ứng viên có kinh nghiệm với smart contract và frontend React/Next.js.');
  final _skillSearch = TextEditingController();
  final _skills = ['React', 'Smart Contract', 'Next.js', 'UI/UX Design'];
  String _category = 'Blockchain & Smart Contract';
  String _currency = 'USDT (US\$)';
  String _duration = '1 – 2 tháng';
  String _location = 'Remote';
  String? _budgetError;

  @override
  void initState() {
    super.initState();
    if (widget.initialBudget case final budget?) _setBudget(budget);
  }

  @override
  void dispose() {
    for (final controller in [
      _title,
      _minimum,
      _maximum,
      _description,
      _skillSearch
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final gap = SizedBox(height: 12 * s);
    return JobsPage(
        title: 'Đăng job mới',
        subtitle: 'Tìm kiếm freelancer phù hợp cho dự án của bạn',
        action: JobAction(
            key: const Key('job-primary-action'),
            label: 'Đăng job',
            icon: Icons.send_outlined,
            onPressed: _submit),
        children: [
          Padding(
              padding: EdgeInsets.symmetric(horizontal: 10 * s),
              child: JobPanel(
                  padding: 14,
                  child: Form(
                      key: _form,
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            JobFieldLabel('Tiêu đề job',
                                required: true,
                                counter: '${_title.text.length}/120'),
                            _input(_title,
                                key: const Key('job-title'), maxLength: 120),
                            gap,
                            const JobFieldLabel('Danh mục', required: true),
                            _select(
                                _category,
                                [
                                  'Blockchain & Smart Contract',
                                  'Frontend',
                                  'UI/UX Design',
                                  'Mobile App'
                                ],
                                (value) => setState(() => _category = value),
                                icon: Icons.view_in_ar_outlined),
                            gap,
                            const JobFieldLabel('Ngân sách dự kiến',
                                required: true),
                            Align(
                              alignment: Alignment.centerLeft,
                              child: TextButton.icon(
                                onPressed: _suggestBudget,
                                icon: const Icon(Icons.auto_awesome_rounded,
                                    size: 16),
                                label: const Text('AI gợi ý giá'),
                              ),
                            ),
                            Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(
                                      flex: 5,
                                      child: _select(
                                          _currency,
                                          ['USDT (US\$)', 'AVAX', 'VND'],
                                          (value) =>
                                              setState(() => _currency = value),
                                          key: ValueKey(_currency))),
                                  SizedBox(width: 6 * s),
                                  Expanded(
                                      flex: 3,
                                      child: _input(_minimum,
                                          key: const Key('budget-min'),
                                          number: true)),
                                  Padding(
                                      padding: EdgeInsets.symmetric(
                                          horizontal: 5 * s, vertical: 10 * s),
                                      child: Text('–',
                                          style: JobsStyle.text(context, 13))),
                                  Expanded(
                                      flex: 3,
                                      child: _input(_maximum,
                                          key: const Key('budget-max'),
                                          number: true)),
                                ]),
                            if (_budgetError != null)
                              Padding(
                                  padding: const EdgeInsets.only(top: 5),
                                  child: Text(_budgetError!,
                                      style: JobsStyle.text(context, 11,
                                          color: Colors.red))),
                            gap,
                            Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(
                                      child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                        const JobFieldLabel(
                                            'Thời gian thực hiện',
                                            required: true),
                                        _select(
                                            _duration,
                                            [
                                              '1 – 2 tháng',
                                              '2 – 3 tháng',
                                              '2 – 4 tuần'
                                            ],
                                            (value) => setState(
                                                () => _duration = value),
                                            icon:
                                                Icons.calendar_month_outlined),
                                      ])),
                                  SizedBox(width: 16 * s),
                                  Expanded(
                                      child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                        const JobFieldLabel(
                                            'Hình thức làm việc'),
                                        _select(
                                            _location,
                                            ['Remote', 'Hybrid', 'On-site'],
                                            (value) => setState(
                                                () => _location = value),
                                            icon: Icons.language_rounded),
                                      ])),
                                ]),
                            gap,
                            const JobFieldLabel('Kỹ năng yêu cầu',
                                required: true),
                            TextField(
                                controller: _skillSearch,
                                style: JobsStyle.text(context, 12.5),
                                decoration: JobsStyle.input(context,
                                    hint: 'Tìm hoặc chọn kỹ năng...',
                                    prefix: const Icon(Icons.search_rounded,
                                        size: 18, color: JobsStyle.muted),
                                    suffix: IconButton(
                                        tooltip: 'Thêm kỹ năng',
                                        icon: const Icon(Icons.add_rounded,
                                            size: 18),
                                        onPressed: _addSkill)),
                                onSubmitted: (_) => _addSkill()),
                            SizedBox(height: 7 * s),
                            JobTags(
                                labels: _skills,
                                onRemove: (skill) =>
                                    setState(() => _skills.remove(skill))),
                            gap,
                            JobFieldLabel('Mô tả dự án',
                                required: true,
                                counter: '${_description.text.length}/2000'),
                            _input(_description, maxLines: 4, maxLength: 2000),
                            gap,
                            const JobFieldLabel('Tài liệu đính kèm (tùy chọn)'),
                            InkWell(
                                onTap: _attachmentInfo,
                                borderRadius: BorderRadius.circular(8),
                                child: CustomPaint(
                                    painter: _DashedBorder(),
                                    child: Padding(
                                        padding: EdgeInsets.symmetric(
                                            horizontal: 12 * s,
                                            vertical: 11 * s),
                                        child: Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            children: [
                                              Icon(Icons.cloud_upload_outlined,
                                                  color: JobsStyle.blue,
                                                  size: 21 * s),
                                              SizedBox(width: 12 * s),
                                              Flexible(
                                                  child: Column(
                                                      crossAxisAlignment:
                                                          CrossAxisAlignment
                                                              .start,
                                                      children: [
                                                    Text.rich(
                                                        TextSpan(
                                                            text:
                                                                'Kéo thả file vào đây hoặc ',
                                                            children: [
                                                              TextSpan(
                                                                  text:
                                                                      'chọn file',
                                                                  style: JobsStyle.text(
                                                                      context,
                                                                      11.5,
                                                                      color: JobsStyle
                                                                          .blue))
                                                            ]),
                                                        style: JobsStyle.text(
                                                            context, 11.5,
                                                            color: JobsStyle
                                                                .muted)),
                                                    SizedBox(height: 3 * s),
                                                    Text(
                                                        'Hỗ trợ PDF, DOC, PNG, ZIP (tối đa 50MB)',
                                                        style: JobsStyle.text(
                                                            context, 10,
                                                            color: JobsStyle
                                                                .muted)),
                                                  ])),
                                            ])))),
                          ])))),
        ]);
  }

  Widget _input(TextEditingController controller,
          {Key? key, int maxLines = 1, int? maxLength, bool number = false}) =>
      TextFormField(
        key: key,
        controller: controller,
        maxLines: maxLines,
        maxLength: maxLength,
        keyboardType: number
            ? const TextInputType.numberWithOptions(decimal: true)
            : maxLines > 1
                ? TextInputType.multiline
                : TextInputType.text,
        style: JobsStyle.text(context, 12.5, color: JobsStyle.muted),
        decoration: JobsStyle.input(context).copyWith(counterText: ''),
        onChanged: (_) => setState(() {}),
        validator: number
            ? null
            : (value) => value == null || value.trim().isEmpty
                ? 'Vui lòng nhập thông tin.'
                : null,
      );

  Widget _select(
          String value, List<String> options, ValueChanged<String> changed,
          {IconData? icon, Key? key}) =>
      DropdownButtonFormField<String>(
          key: key,
          initialValue: value,
          isExpanded: true,
          style: JobsStyle.text(context, 12, color: JobsStyle.muted),
          decoration: JobsStyle.input(context,
                  prefix: icon == null
                      ? null
                      : Icon(icon, size: 18, color: JobsStyle.blue))
              .copyWith(
                  contentPadding: EdgeInsets.symmetric(
                      horizontal: 8 * JobsStyle.scale(context),
                      vertical: 8 * JobsStyle.scale(context))),
          icon: const Icon(Icons.keyboard_arrow_down_rounded,
              size: 16, color: JobsStyle.muted),
          items: options
              .map((option) => DropdownMenuItem(
                  value: option,
                  child: Text(option, overflow: TextOverflow.ellipsis)))
              .toList(),
          onChanged: (value) {
            if (value != null) changed(value);
          });

  void _addSkill() {
    final skill = _skillSearch.text.trim();
    if (skill.isNotEmpty &&
        skill.length <= 40 &&
        !_skills
            .any((existing) => existing.toLowerCase() == skill.toLowerCase())) {
      setState(() => _skills.add(skill));
      _skillSearch.clear();
    }
  }

  Future<void> _suggestBudget() async {
    final budget = await context.push<JobBudget>(
      Uri(path: RouteNames.jobPricing, queryParameters: {'draft': '1'})
          .toString(),
    );
    if (!mounted || budget == null) return;
    setState(() => _setBudget(budget));
  }

  void _setBudget(JobBudget budget) {
    _currency = 'VND';
    _minimum.text = budgetInput(budget.minimum);
    _maximum.text = budgetInput(budget.maximum);
    _budgetError = null;
  }

  void _submit() {
    FocusScope.of(context).unfocus();
    final minimum = double.tryParse(_minimum.text.replaceAll(',', '').trim());
    final maximum = double.tryParse(_maximum.text.replaceAll(',', '').trim());
    setState(() => _budgetError = minimum == null ||
            maximum == null ||
            !minimum.isFinite ||
            !maximum.isFinite ||
            minimum <= 0 ||
            maximum <= 0
        ? 'Nhập ngân sách hợp lệ lớn hơn 0.'
        : maximum < minimum
            ? 'Ngân sách tối đa phải lớn hơn hoặc bằng tối thiểu.'
            : _currency == 'VND' && (minimum % 1 != 0 || maximum % 1 != 0)
                ? 'Ngân sách VND phải là số nguyên.'
                : null);
    if (!_form.currentState!.validate() ||
        _budgetError != null ||
        minimum == null) {
      return;
    }
    if (_skills.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Chọn ít nhất một kỹ năng.')));
      return;
    }
    final job = JobPreview(
      title: _title.text.trim(),
      company: 'Dự án của bạn',
      budget: _currency == 'VND'
          ? '${_minimum.text}–${_maximum.text} ₫'
          : '${_currency == 'AVAX' ? 'AVAX' : 'US\$'} ${_minimum.text} - ${_maximum.text}',
      minimumVnd: _currency == 'VND' ? minimum.toInt() : null,
      duration: _duration,
      skills: List.of(_skills),
      description: _description.text.trim(),
      category: _category,
    );
    widget.workspace?.publish(job);
    context.push(RouteNames.jobMatching, extra: job);
  }

  void _attachmentInfo() => showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
              title: const Text('Tài liệu đính kèm'),
              content: const Text(
                  'Hỗ trợ PDF, DOC, PNG, ZIP, tối đa 50MB. Đây là bản xem trước UI; chọn và tải tệp sẽ khả dụng khi tích hợp dịch vụ upload.'),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(dialogContext),
                    child: const Text('Đã hiểu'))
              ]));
}

class _DashedBorder extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..addRRect(RRect.fromRectAndRadius(
          Offset.zero & size, const Radius.circular(8)));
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
