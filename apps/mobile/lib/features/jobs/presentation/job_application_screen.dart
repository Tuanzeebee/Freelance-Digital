import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/safety_repository.dart';
import '../../inbox/presentation/widgets/safety_sheets.dart';
import '../../profile/data/profile_level.dart';
import '../../profile/providers/profile_providers.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'widgets/apply_profile_sheet.dart';
import 'widgets/job_attachments.dart';
import 'widgets/jobs_ui.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/app_prefs.dart';

/// A job's detail and the proposal form (T4: an NDA job shows only its
/// summary until the reader signs).
class JobApplicationScreen extends ConsumerWidget {
  const JobApplicationScreen({super.key, required this.jobId});
  final String jobId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final view = ref.watch(jobViewProvider(jobId));
    return view.when(
      data: (v) => _ApplyForm(key: ValueKey(v.access), view: v),
      loading: () => JobsPage(
        subtitle: '',
        title: tr('Ứng tuyển', 'Apply'),
        children: const [
          Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator()),
          ),
        ],
      ),
      error: (e, _) => JobsPage(
        subtitle: '',
        title: tr('Ứng tuyển', 'Apply'),
        children: [
          AsyncView(
            value: view,
            onRetry: () => ref.invalidate(jobViewProvider(jobId)),
            data: (_) => const SizedBox(),
          ),
        ],
      ),
    );
  }
}

int? parseVnd(String text) {
  final digits = text.replaceAll(RegExp(r'[^0-9]'), '');
  return digits.isEmpty || digits.length > 12 ? null : int.parse(digits);
}

String groupVnd(int value) => value.toString().replaceAllMapped(
  RegExp(r'\B(?=(\d{3})+(?!\d))'),
  (_) => '.',
);

/// Starting price and days (web `proposalDefaults`): the budget's midpoint
/// or its one valid bound, and the job's duration.
({int? price, int? days}) proposalDefaults(Job j) {
  bool ok(int n) => n >= JobLimits.minVnd && n <= JobLimits.maxVnd;
  final lo = ok(j.budgetMinVnd) ? j.budgetMinVnd : null;
  final hi = ok(j.budgetMaxVnd) ? j.budgetMaxVnd : null;
  var price = lo ?? hi;
  if (j.budgetType != 'fixed' && lo != null && hi != null && lo <= hi) {
    price = (lo + hi) ~/ 2;
  }
  final d = j.durationDays;
  return (price: price, days: d >= 1 && d <= JobLimits.maxDays ? d : null);
}

String? priceError(String text) {
  final v = parseVnd(text);
  return v == null || v < JobLimits.minVnd || v > JobLimits.maxVnd
      ? tr(
          'Giá đề xuất từ ${formatVnd(JobLimits.minVnd)} đến ${formatVnd(JobLimits.maxVnd)}.',
          'Proposed price from ${formatVnd(JobLimits.minVnd)} to ${formatVnd(JobLimits.maxVnd)}.',
        )
      : null;
}

String? daysError(String text) {
  final v = int.tryParse(text.trim());
  return v == null || v < 1 || v > JobLimits.maxDays
      ? tr(
          'Từ 1 đến ${JobLimits.maxDays} ngày.',
          '1 to ${JobLimits.maxDays} days.',
        )
      : null;
}

class _ApplyForm extends ConsumerStatefulWidget {
  const _ApplyForm({super.key, required this.view});
  final JobView view;

  @override
  ConsumerState<_ApplyForm> createState() => _ApplyFormState();
}

class _ApplyFormState extends ConsumerState<_ApplyForm> {
  final _form = GlobalKey<FormState>();
  final _intro = TextEditingController();
  late final _amount = TextEditingController(
    text: switch (proposalDefaults(job).price) {
      final int v => groupVnd(v),
      null => '',
    },
  );
  late final _days = TextEditingController(
    text: proposalDefaults(job).days?.toString() ?? '',
  );
  bool _busy = false;

  Job get job => widget.view.job;
  bool get locked => widget.view.summaryOnly;

  @override
  void dispose() {
    _intro.dispose();
    _amount.dispose();
    _days.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final me = ref.watch(myProfileProvider).value;
    final verified = me?.kycVerified ?? false;
    final missing = me == null || locked
        ? const <ApplyItem>[]
        : applyMissing(me);
    return JobsPage(
      menu: job.clientId != null && job.clientId == me?.id
          ? null
          : ReportMenuButton(
              onReport: () => showReportSheet(
                context,
                kind: ReportKind.job,
                targetId: job.id,
              ),
            ),
      title: tr('Ứng tuyển', 'Apply'),
      subtitle: locked
          ? tr(
              'Job bảo mật: ký NDA để xem chi tiết và ứng tuyển',
              'Confidential job: sign the NDA to see details and apply',
            )
          : tr(
              'Gửi đề xuất của bạn cho dự án này',
              'Send your proposal for this project',
            ),
      action: JobAction(
        key: const Key('job-primary-action'),
        label: locked
            ? tr('Đọc và ký NDA', 'Read and sign the NDA')
            : tr('Gửi ứng tuyển', 'Send application'),
        icon: locked ? Icons.lock_open_rounded : Icons.send_outlined,
        onPressed: _busy || job.status != JobStatus.open || missing.isNotEmpty
            ? null
            : locked
            ? _signNda
            : _submit,
      ),
      children: [
        if (missing.isNotEmpty)
          Padding(
            padding: EdgeInsets.fromLTRB(10 * s, 0, 10 * s, 10 * s),
            child: JobPanel(
              padding: 14,
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      tr(
                        'Hãy thêm tiêu đề và kỹ năng vào hồ sơ trước khi gửi.',
                        'Add a title and skills to your profile before sending.',
                      ),
                      style: JobsStyle.text(12.5),
                    ),
                  ),
                  SizedBox(width: 8 * s),
                  TextButton(
                    onPressed: () =>
                        showApplyProfileSheet(context, me!, missing),
                    child: Text(tr('Bổ sung hồ sơ', 'Complete profile')),
                  ),
                ],
              ),
            ),
          ),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 10 * s),
          child: JobPanel(
            padding: 14,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                JobSummary(
                  job: job,
                  trailing: SizedBox(
                    width: 83 * s,
                    child: JobAction(
                      compact: true,
                      label: tr('Xem chi tiết', 'View details'),
                      outlined: true,
                      onPressed: _details,
                    ),
                  ),
                ),
                SizedBox(height: 10 * s),
                JobTags(labels: job.skills),
                if (job.status != JobStatus.open) ...[
                  SizedBox(height: 8 * s),
                  Text(
                    tr(
                      'Job đã đóng, không nhận ứng tuyển mới.',
                      'This job is closed and takes no new applications.',
                    ),
                    style: JobsStyle.text(11.5, color: JobsStyle.muted),
                  ),
                ],
              ],
            ),
          ),
        ),
        SizedBox(height: 13 * s),
        if (locked)
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 18 * s),
            child: _NdaNotice(job: job),
          )
        else
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 18 * s),
            child: Form(
              key: _form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  JobFieldLabel(
                    tr('Thư giới thiệu', 'Cover letter'),
                    required: true,
                    counter:
                        '${_intro.text.trim().runes.length}/${JobLimits.maxLetter}',
                  ),
                  TextFormField(
                    key: const Key('proposal-letter'),
                    controller: _intro,
                    maxLines: 6,
                    maxLength: JobLimits.maxLetter,
                    keyboardType: TextInputType.multiline,
                    style: JobsStyle.text(12.5, color: JobsStyle.muted),
                    decoration: JobsStyle.input(
                      context,
                      hint: tr(
                        'Giới thiệu kinh nghiệm và cách bạn sẽ làm dự án này. Có thể dán link portfolio.',
                        'Describe your experience and how you would do this project. You can paste a portfolio link.',
                      ),
                    ).copyWith(counterText: ''),
                    onChanged: (_) => setState(() {}),
                    validator: (value) {
                      final n = (value ?? '').trim().runes.length;
                      return n < JobLimits.minLetter
                          ? tr(
                              'Thư giới thiệu tối thiểu ${JobLimits.minLetter} ký tự.',
                              'The cover letter needs at least ${JobLimits.minLetter} characters.',
                            )
                          : null;
                    },
                  ),
                  SizedBox(height: 13 * s),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 6,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            JobFieldLabel(
                              tr('Mức phí đề xuất (VND)', 'Proposed fee (VND)'),
                              required: true,
                            ),
                            TextFormField(
                              key: const Key('proposal-amount'),
                              controller: _amount,
                              keyboardType: TextInputType.number,
                              inputFormatters: [
                                FilteringTextInputFormatter.allow(
                                  RegExp(r'[0-9.]'),
                                ),
                              ],
                              style: JobsStyle.text(
                                12.5,
                                color: JobsStyle.muted,
                              ),
                              decoration: JobsStyle.input(context),
                              validator: (v) => priceError(v ?? ''),
                            ),
                          ],
                        ),
                      ),
                      SizedBox(width: 15 * s),
                      Expanded(
                        flex: 5,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            JobFieldLabel(
                              tr('Số ngày hoàn thành', 'Days to finish'),
                              required: true,
                            ),
                            TextFormField(
                              key: const Key('proposal-days'),
                              controller: _days,
                              keyboardType: TextInputType.number,
                              inputFormatters: [
                                FilteringTextInputFormatter.digitsOnly,
                              ],
                              style: JobsStyle.text(
                                12.5,
                                color: JobsStyle.muted,
                              ),
                              decoration: JobsStyle.input(
                                context,
                                prefix: Icon(
                                  Icons.calendar_month_outlined,
                                  size: 17,
                                  color: JobsStyle.muted,
                                ),
                              ),
                              validator: (v) => daysError(v ?? ''),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (verified) ...[
                    SizedBox(height: 11 * s),
                    const _VerifiedBox(),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }

  void _say(String text, {SnackBarAction? action}) =>
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(text), action: action));

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(jobsRepositoryProvider)
          .apply(
            job.id,
            parseVnd(_amount.text)!,
            int.parse(_days.text.trim()),
            _intro.text.trim(),
          );
      ref
        ..invalidate(myProposalsProvider)
        ..invalidate(jobViewProvider(job.id));
      if (!mounted) return;
      _say(tr('Đã gửi ứng tuyển.', 'Application sent.'));
      context.pushReplacement(RouteNames.jobApplications);
    } catch (e) {
      if (mounted) {
        _say(
          errorText(e),
          action: SnackBarAction(
            label: tr('Xem danh sách', 'View list'),
            onPressed: () => context.push(RouteNames.jobApplications),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _signNda() async {
    final signed = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => NdaSheet(jobId: job.id),
    );
    if (signed == true && mounted) {
      _say(
        tr(
          'Đã ký NDA. Bạn có thể xem chi tiết và ứng tuyển.',
          'NDA signed. You can now see the details and apply.',
        ),
      );
      ref.invalidate(jobViewProvider(job.id));
    }
  }

  void _details() => showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => JobDetailsSheet(view: widget.view),
  );
}

class _NdaNotice extends StatelessWidget {
  const _NdaNotice({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) => JobPanel(
    key: const Key('job-nda-notice'),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Icon(Icons.lock_outline_rounded, color: JobsStyle.blue),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                tr('Job bảo mật (NDA)', 'Confidential job (NDA)'),
                style: JobsStyle.text(13.5, weight: FontWeight.w700),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (job.summary.isNotEmpty)
          Text(job.summary, style: JobsStyle.text(12.5)),
        if (job.ndaPenaltyVnd > 0) ...[
          const SizedBox(height: 8),
          Text(
            tr(
              'Phí phạt khi vi phạm: ${formatVnd(job.ndaPenaltyVnd)}',
              'Breach penalty: ${formatVnd(job.ndaPenaltyVnd)}',
            ),
            style: JobsStyle.text(12, color: JobsStyle.muted),
          ),
        ],
        const SizedBox(height: 8),
        Text(
          tr(
            'Ký NDA để xem mô tả, file đính kèm và gửi ứng tuyển.',
            'Sign the NDA to see the description and attachments and to apply.',
          ),
          style: JobsStyle.text(12, color: JobsStyle.muted),
        ),
      ],
    ),
  );
}

class _VerifiedBox extends StatelessWidget {
  const _VerifiedBox();

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    return Container(
      padding: EdgeInsets.all(9 * s),
      decoration: BoxDecoration(
        color: AppColors.tone(const Color(0xFFEDFCF5), const Color(0xFF0B2E22)),
        border: Border.all(color: const Color(0xFFC4EEDD)),
        borderRadius: BorderRadius.circular(11),
      ),
      child: Row(
        children: [
          Icon(
            Icons.verified_user_rounded,
            color: const Color(0xFF079847),
            size: 31 * s,
          ),
          SizedBox(width: 8 * s),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tr(
                    'Hồ sơ của bạn đã được xác minh',
                    'Your profile is verified',
                  ),
                  style: JobsStyle.text(
                    10.5,
                    color: const Color(0xFF067641),
                    weight: FontWeight.w600,
                  ),
                ),
                SizedBox(height: 2 * s),
                Text(
                  tr(
                    'Tăng độ tin cậy và cơ hội được chọn',
                    'More trust and a better chance of being picked',
                  ),
                  style: JobsStyle.text(9, color: JobsStyle.muted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The job's full brief: what a reader of a signed or public job sees.
class JobDetailsSheet extends StatelessWidget {
  const JobDetailsSheet({super.key, required this.view});
  final JobView view;

  @override
  Widget build(BuildContext context) {
    final job = view.job;
    Widget section(String title, Widget body) => Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: JobsStyle.text(13, weight: FontWeight.w700)),
          const SizedBox(height: 6),
          body,
        ],
      ),
    );
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            JobSummary(job: job),
            const SizedBox(height: 10),
            Wrap(
              spacing: 14,
              runSpacing: 6,
              children: [
                if (job.level != null)
                  Text(
                    tr(
                      'Cấp độ: ${job.level!.label}',
                      'Level: ${job.level!.label}',
                    ),
                    style: JobsStyle.text(12, color: JobsStyle.muted),
                  ),
                if (job.projectType != null)
                  Text(
                    tr(
                      'Loại dự án: ${job.projectType!.label}',
                      'Project type: ${job.projectType!.label}',
                    ),
                    style: JobsStyle.text(12, color: JobsStyle.muted),
                  ),
                if (job.deadline.isNotEmpty)
                  Text(
                    tr(
                      'Hạn chót: ${formatDeadline(job.deadline)}',
                      'Deadline: ${formatDeadline(job.deadline)}',
                    ),
                    style: JobsStyle.text(12, color: JobsStyle.muted),
                  ),
                Text(
                  tr(
                    '${view.applicantsCount} người đã ứng tuyển',
                    '${view.applicantsCount} applicants',
                  ),
                  style: JobsStyle.text(12, color: JobsStyle.muted),
                ),
              ],
            ),
            section(
              view.summaryOnly
                  ? tr('Tóm tắt', 'Summary')
                  : tr('Mô tả', 'Description'),
              Text(jobBlurb(view), style: JobsStyle.text(13.5)),
            ),
            if (job.deliverables.isNotEmpty)
              section(
                tr('Sản phẩm bàn giao', 'Deliverables'),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final d in job.deliverables)
                      Text('• $d', style: JobsStyle.text(13)),
                  ],
                ),
              ),
            if (job.targetAudience.isNotEmpty)
              section(
                tr('Đối tượng người dùng', 'Target users'),
                Text(job.targetAudience, style: JobsStyle.text(13)),
              ),
            if (job.figmaUrl.isNotEmpty)
              section(
                'Link Figma',
                SelectableText(job.figmaUrl, style: JobsStyle.text(12.5)),
              ),
            if (view.attachments.isNotEmpty)
              section(
                tr('Tài liệu của client', 'Client documents'),
                JobAttachments(jobId: job.id, attachments: view.attachments),
              ),
            section(tr('Kỹ năng', 'Skills'), JobTags(labels: job.skills)),
          ],
        ),
      ),
    );
  }
}

/// The NDA text and the signature (`POST /jobs/:id/nda/accept`). Pops true
/// once signed.
class NdaSheet extends ConsumerStatefulWidget {
  const NdaSheet({super.key, required this.jobId});
  final String jobId;

  @override
  ConsumerState<NdaSheet> createState() => _NdaSheetState();
}

class _NdaSheetState extends ConsumerState<NdaSheet> {
  bool _agreed = false, _busy = false;
  String? _error;

  @override
  Widget build(BuildContext context) {
    final terms = ref.watch(ndaTermsProvider(widget.jobId));
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: AsyncView(
          value: terms,
          onRetry: () => ref.invalidate(ndaTermsProvider(widget.jobId)),
          data: (t) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                tr(
                  'Thỏa thuận bảo mật (NDA)',
                  'Non-disclosure agreement (NDA)',
                ),
                style: JobsStyle.text(16, weight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              Flexible(
                child: SingleChildScrollView(
                  child: SelectableText(t.text, style: JobsStyle.text(12.5)),
                ),
              ),
              if (t.penaltyVnd > 0) ...[
                const SizedBox(height: 8),
                Text(
                  tr(
                    'Phí phạt khi vi phạm: ${formatVnd(t.penaltyVnd)}',
                    'Breach penalty: ${formatVnd(t.penaltyVnd)}',
                  ),
                  style: JobsStyle.text(12, weight: FontWeight.w600),
                ),
              ],
              CheckboxListTile(
                key: const Key('nda-agree'),
                value: _agreed,
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                onChanged: (v) => setState(() => _agreed = v ?? false),
                title: Text(
                  tr(
                    'Tôi đã đọc và đồng ý với thỏa thuận này.',
                    'I have read and agree to this agreement.',
                  ),
                  style: JobsStyle.text(12.5),
                ),
              ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    _error!,
                    style: JobsStyle.text(12, color: Colors.red.shade700),
                  ),
                ),
              FilledButton(
                key: const Key('nda-sign'),
                onPressed: !_agreed || _busy ? null : () => _sign(t.ndaHash),
                child: Text(tr('Ký NDA', 'Sign NDA')),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _sign(String hash) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(jobsRepositoryProvider).acceptNda(widget.jobId, hash);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      // NDA_CHANGED: show the new text, ask again.
      ref.invalidate(ndaTermsProvider(widget.jobId));
      if (mounted) {
        setState(() {
          _error = errorText(e);
          _agreed = false;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }
}
