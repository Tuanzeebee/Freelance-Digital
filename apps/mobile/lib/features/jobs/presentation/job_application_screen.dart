import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import '../data/job_applications_preview.dart';
import '../data/job_preview.dart';
import '../data/job_workspace_preview.dart';
import 'widgets/jobs_ui.dart';

class JobApplicationScreen extends StatefulWidget {
  const JobApplicationScreen({
    super.key,
    required this.job,
    this.applications,
  });

  final JobPreview job;
  final JobApplicationsPreview? applications;
  @override
  State<JobApplicationScreen> createState() => _JobApplicationScreenState();
}

class _JobApplicationScreenState extends State<JobApplicationScreen> {
  final _form = GlobalKey<FormState>();
  final _intro = TextEditingController(
      text:
          'Xin chào,\n\nTôi rất quan tâm đến dự án này. Với 3 năm kinh nghiệm phát triển dApp và smart contract trên Ethereum, tôi tin rằng mình có thể mang lại giải pháp chất lượng và đúng tiến độ cho dự án của bạn...');
  late final _amount = TextEditingController(
    text: switch (widget.job.minimumVnd) {
      final int value => budgetInput(value),
      null => '3,000',
    },
  );
  final _portfolioInput = TextEditingController();
  final _links = ['my-defi-portfolio.vercel.app', 'staking-protocol-case.pdf'];
  final _skills = ['React', 'Smart Contract', 'Next.js', 'Web3'];
  late String _currency = widget.job.minimumVnd == null ? 'USDT (US\$)' : 'VND';
  String _duration = '6 tuần';
  String? _linkError;

  @override
  void dispose() {
    _intro.dispose();
    _amount.dispose();
    _portfolioInput.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    return JobsPage(
        title: 'Ứng tuyển',
        subtitle: 'Gửi hồ sơ và đề xuất của bạn cho dự án này',
        action: JobAction(
            key: const Key('job-primary-action'),
            label: 'Gửi ứng tuyển',
            icon: Icons.send_outlined,
            onPressed: _submit),
        children: [
          Padding(
              padding: EdgeInsets.symmetric(horizontal: 10 * s),
              child: JobPanel(
                  padding: 14,
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        JobSummary(
                            job: widget.job,
                            trailing: SizedBox(
                                width: 83 * s,
                                child: JobAction(
                                    compact: true,
                                    label: 'Xem chi tiết',
                                    outlined: true,
                                    onPressed: _details))),
                        SizedBox(height: 10 * s),
                        JobTags(labels: widget.job.skills),
                      ]))),
          SizedBox(height: 13 * s),
          Padding(
              padding: EdgeInsets.symmetric(horizontal: 18 * s),
              child: Form(
                  key: _form,
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        JobFieldLabel('Thư giới thiệu',
                            required: true,
                            counter: '${_intro.text.length}/2000'),
                        TextFormField(
                            controller: _intro,
                            maxLines: 6,
                            maxLength: 2000,
                            keyboardType: TextInputType.multiline,
                            style: JobsStyle.text(12.5, color: JobsStyle.muted),
                            decoration: JobsStyle.input(context)
                                .copyWith(counterText: ''),
                            onChanged: (_) => setState(() {}),
                            validator: (value) =>
                                value == null || value.trim().isEmpty
                                    ? 'Vui lòng nhập thư giới thiệu.'
                                    : null),
                        SizedBox(height: 13 * s),
                        Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                  flex: 6,
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        const JobFieldLabel('Mức phí đề xuất',
                                            required: true),
                                        Row(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Expanded(
                                                  flex: 5,
                                                  child: _select(
                                                      _currency,
                                                      widget.job.minimumVnd ==
                                                              null
                                                          ? [
                                                              'USDT (US\$)',
                                                              'AVAX'
                                                            ]
                                                          : ['VND'],
                                                      (value) => setState(() =>
                                                          _currency = value))),
                                              SizedBox(width: 7 * s),
                                              Expanded(
                                                  flex: 3,
                                                  child: TextFormField(
                                                      key: const Key(
                                                          'proposal-amount'),
                                                      controller: _amount,
                                                      keyboardType:
                                                          const TextInputType
                                                              .numberWithOptions(
                                                              decimal: true),
                                                      style: JobsStyle.text(
                                                          12.5,
                                                          color:
                                                              JobsStyle.muted),
                                                      decoration:
                                                          JobsStyle.input(
                                                              context),
                                                      validator: (value) {
                                                        final amount =
                                                            double.tryParse(
                                                                (value ?? '')
                                                                    .replaceAll(
                                                                        ',', '')
                                                                    .trim());
                                                        return amount == null ||
                                                                !amount
                                                                    .isFinite ||
                                                                amount <= 0
                                                            ? 'Nhập mức phí lớn hơn 0.'
                                                            : null;
                                                      })),
                                            ]),
                                      ])),
                              SizedBox(width: 15 * s),
                              Expanded(
                                  flex: 5,
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        const JobFieldLabel(
                                            'Thời gian hoàn thành',
                                            required: true),
                                        _select(
                                            _duration,
                                            [
                                              '6 tuần',
                                              '4 tuần',
                                              '8 tuần',
                                              '3 tháng'
                                            ],
                                            (value) => setState(
                                                () => _duration = value),
                                            icon:
                                                Icons.calendar_month_outlined),
                                      ])),
                            ]),
                        SizedBox(height: 13 * s),
                        const JobFieldLabel(
                            'Portfolio / Link sản phẩm (tùy chọn)'),
                        TextField(
                            controller: _portfolioInput,
                            keyboardType: TextInputType.url,
                            style: JobsStyle.text(12.5),
                            onSubmitted: (_) => _addLink(),
                            decoration: JobsStyle.input(context,
                                    hint: 'https://',
                                    prefix: const Icon(Icons.search_rounded,
                                        size: 18, color: JobsStyle.muted))
                                .copyWith(errorText: _linkError)),
                        SizedBox(height: 5 * s),
                        for (final link in _links)
                          Padding(
                              padding: EdgeInsets.only(bottom: 5 * s),
                              child: Row(children: [
                                Container(
                                    width: 28 * s,
                                    height: 25 * s,
                                    decoration: BoxDecoration(
                                        color: const Color(0xFFF0F4FC),
                                        borderRadius: BorderRadius.circular(8)),
                                    child: Icon(
                                        link.endsWith('.pdf')
                                            ? Icons.description_outlined
                                            : Icons.link_rounded,
                                        color: JobsStyle.blue,
                                        size: 18 * s)),
                                SizedBox(width: 8 * s),
                                Expanded(
                                    child: Container(
                                        padding: EdgeInsets.only(left: 9 * s),
                                        decoration: BoxDecoration(
                                            color: Colors.white,
                                            border: Border.all(
                                                color: const Color(0xFFECF1F9)),
                                            borderRadius:
                                                BorderRadius.circular(8)),
                                        child: Row(children: [
                                          Expanded(
                                              child: Text(link,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                  style: JobsStyle.text(11.5))),
                                          SizedBox(
                                              width: 27 * s,
                                              height: 25 * s,
                                              child: IconButton(
                                                  tooltip: 'Xóa $link',
                                                  padding: EdgeInsets.zero,
                                                  onPressed: () => setState(
                                                      () =>
                                                          _links.remove(link)),
                                                  icon: Icon(
                                                      Icons.close_rounded,
                                                      size: 15 * s,
                                                      color: JobsStyle.muted))),
                                        ]))),
                              ])),
                        OutlinedButton.icon(
                            onPressed: _addLink,
                            style: OutlinedButton.styleFrom(
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                padding: EdgeInsets.symmetric(vertical: 3 * s),
                                minimumSize: Size(0, 27 * s),
                                side:
                                    const BorderSide(color: Color(0xFFBDCEEA)),
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(6)),
                                textStyle: JobsStyle.text(11)),
                            icon: Icon(Icons.add_rounded, size: 15 * s),
                            label: const Text('Thêm link hoặc file khác')),
                        SizedBox(height: 10 * s),
                        const JobFieldLabel('Kỹ năng phù hợp'),
                        JobTags(
                            labels: _skills,
                            onRemove: (skill) =>
                                setState(() => _skills.remove(skill))),
                        SizedBox(height: 11 * s),
                        Container(
                            padding: EdgeInsets.all(9 * s),
                            decoration: BoxDecoration(
                                color: const Color(0xFFEDFCF5),
                                border:
                                    Border.all(color: const Color(0xFFC4EEDD)),
                                borderRadius: BorderRadius.circular(11)),
                            child: Row(children: [
                              Icon(Icons.verified_user_rounded,
                                  color: const Color(0xFF079847), size: 31 * s),
                              SizedBox(width: 8 * s),
                              Expanded(
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                    Text('Hồ sơ của bạn đã được xác minh',
                                        style: JobsStyle.text(10.5,
                                            color: const Color(0xFF067641),
                                            weight: FontWeight.w600)),
                                    SizedBox(height: 2 * s),
                                    Text('Tăng độ tin cậy và cơ hội được chọn',
                                        style: JobsStyle.text(9,
                                            color: JobsStyle.muted)),
                                  ])),
                              SizedBox(width: 6 * s),
                              Flexible(
                                  child: Container(
                                      padding: EdgeInsets.symmetric(
                                          horizontal: 6 * s, vertical: 5 * s),
                                      decoration: BoxDecoration(
                                          color: const Color(0xFFCBF5E3),
                                          borderRadius:
                                              BorderRadius.circular(7)),
                                      child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(Icons.link_rounded,
                                                size: 12 * s,
                                                color: const Color(0xFF07844A)),
                                            SizedBox(width: 3 * s),
                                            Flexible(
                                                child: Text('On-chain Verified',
                                                    style: JobsStyle.text(9,
                                                        color: const Color(
                                                            0xFF07844A)))),
                                          ]))),
                            ])),
                      ]))),
        ]);
  }

  Widget _select(String value, List<String> options, ValueChanged<String> changed,
          {IconData? icon}) =>
      DropdownButtonFormField<String>(
          initialValue: value,
          isExpanded: true,
          style: JobsStyle.text(value == _currency ? 11 : 12,
              color: JobsStyle.muted),
          decoration: JobsStyle.input(context,
                  prefix: icon == null
                      ? null
                      : Icon(icon, size: 17, color: JobsStyle.muted))
              .copyWith(
                  contentPadding: EdgeInsets.symmetric(
                      horizontal: 8 * JobsStyle.scale(context),
                      vertical: 8 * JobsStyle.scale(context))),
          icon: const Icon(Icons.keyboard_arrow_down_rounded,
              size: 14, color: JobsStyle.muted),
          selectedItemBuilder: (_) => options
              .map((option) => Align(alignment: Alignment.centerLeft, child: FittedBox(fit: BoxFit.scaleDown, child: Text(option))))
              .toList(),
          items: options.map((option) => DropdownMenuItem(value: option, child: Text(option, overflow: TextOverflow.ellipsis))).toList(),
          onChanged: (value) {
            if (value != null) changed(value);
          });

  void _submit() {
    FocusScope.of(context).unfocus();
    if (!_form.currentState!.validate()) return;
    final applications = widget.applications;
    final added = applications?.submit(widget.job) ?? true;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(added
            ? 'Đã tạo bản xem trước hồ sơ ứng tuyển.'
            : 'Bạn đã ứng tuyển job này.'),
        action: applications == null
            ? null
            : SnackBarAction(
                label: 'Xem danh sách',
                onPressed: () => context.push(RouteNames.jobApplications),
              ),
      ));
  }

  void _addLink() {
    final value = _portfolioInput.text.trim();
    final uri = Uri.tryParse(value);
    if (uri == null ||
        !['https', 'http'].contains(uri.scheme) ||
        uri.host.isEmpty) {
      setState(() => _linkError = 'Nhập link http:// hoặc https:// hợp lệ.');
      return;
    }
    setState(() {
      _linkError = null;
      if (!_links.contains(value)) _links.add(value);
    });
    _portfolioInput.clear();
  }

  void _details() => showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (_) => SafeArea(
          child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
              child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    JobSummary(job: widget.job),
                    const SizedBox(height: 14),
                    Text(widget.job.description, style: JobsStyle.text(14)),
                    const SizedBox(height: 14),
                    JobTags(labels: widget.job.skills),
                  ]))));
}
