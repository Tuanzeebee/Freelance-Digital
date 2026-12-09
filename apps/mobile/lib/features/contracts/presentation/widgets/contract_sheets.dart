import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exception.dart';
import '../../../../shared/media/open_file.dart';
import '../../../../shared/widgets/async_view.dart';
import '../../../jobs/presentation/widgets/job_attachments.dart';
import '../../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../../jobs/presentation/widgets/jobs_ui.dart';
import '../../data/contract_models.dart';
import '../../data/contract_rules.dart';
import '../../providers/contracts_providers.dart';
import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/app_prefs.dart';

/// Errors of the contract screens: the shared copy, except where the code
/// means something else here.
String contractErrorText(Object e) =>
    e is ApiException && e.code == 'REVIEW_WINDOW_CLOSED'
    ? tr(
        'Đã hết thời hạn nghiệm thu milestone này.',
        'The review period for this milestone is over.',
      )
    : errorText(e);

DateTime _local(String ymdDay) {
  final d = DateTime.parse(ymdDay);
  return DateTime(d.year, d.month, d.day);
}

/// A calendar limited to [min]..[max] (YYYY-MM-DD); null when dismissed.
Future<String?> pickDay(
  BuildContext context, {
  required String min,
  required String max,
  String? initial,
}) async {
  final first = _local(min), last = _local(max);
  var start = initial != null && validYmd(initial) ? _local(initial) : first;
  if (start.isBefore(first)) start = first;
  if (start.isAfter(last)) start = last;
  final d = await showDatePicker(
    context: context,
    firstDate: first,
    lastDate: last,
    initialDate: start,
  );
  return d == null ? null : ymd(d);
}

/// The frame every sheet shares: a title, the fields, one primary action.
class _Sheet extends StatelessWidget {
  const _Sheet({
    required this.title,
    required this.children,
    required this.action,
    required this.onAction,
  });
  final String title, action;
  final List<Widget> children;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(
      left: 16,
      right: 16,
      top: 16,
      bottom: MediaQuery.viewInsetsOf(context).bottom + 16,
    ),
    child: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: workspaceText(15, strong: true)),
          const SizedBox(height: 12),
          ...children,
          const SizedBox(height: 14),
          JobAction(label: action, onPressed: onAction),
        ],
      ),
    ),
  );
}

/// A snack bar left from the last action would cover the sheet's button.
Future<T?> _show<T>(BuildContext context, Widget sheet) {
  ScaffoldMessenger.of(context).hideCurrentSnackBar();
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: AppColors.surface,
    builder: (_) => sheet,
  );
}

InputDecoration _input(BuildContext context, String? hint, String? error) =>
    JobsStyle.input(
      context,
      hint: hint,
    ).copyWith(errorText: error, errorMaxLines: 3);

/// One required text (decline, cancel, revision, termination reply).
Future<String?> askReason(
  BuildContext context, {
  required String title,
  required String hint,
  required String action,
  int max = 500,
}) => _show(
  context,
  _ReasonSheet(title: title, hint: hint, action: action, max: max),
);

class _ReasonSheet extends StatefulWidget {
  const _ReasonSheet({
    required this.title,
    required this.hint,
    required this.action,
    required this.max,
  });
  final String title, hint, action;
  final int max;

  @override
  State<_ReasonSheet> createState() => _ReasonSheetState();
}

class _ReasonSheetState extends State<_ReasonSheet> {
  final _text = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _Sheet(
    title: widget.title,
    action: widget.action,
    onAction: () {
      final e = validateReason(_text.text, widget.max)['reason'];
      if (e != null) return setState(() => _error = e);
      Navigator.pop(context, _text.text.trim());
    },
    children: [
      TextField(
        key: const Key('reason-text'),
        controller: _text,
        maxLines: 4,
        maxLength: widget.max,
        decoration: _input(context, widget.hint, _error),
      ),
    ],
  );
}

/// The signer's legal name and address (written into the contract).
Future<(String, String)?> askParty(BuildContext context, ContractParty? me) =>
    _show(context, _PartySheet(me));

class _PartySheet extends StatefulWidget {
  const _PartySheet(this.me);
  final ContractParty? me;

  @override
  State<_PartySheet> createState() => _PartySheetState();
}

class _PartySheetState extends State<_PartySheet> {
  late final _name = TextEditingController(text: widget.me?.legalName);
  late final _address = TextEditingController(text: widget.me?.address);
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _name.dispose();
    _address.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _Sheet(
    title: tr('Thông tin pháp lý', 'Legal details'),
    action: tr('Lưu thông tin', 'Save details'),
    onAction: () {
      final e = validateParty(_name.text, _address.text);
      if (e.isNotEmpty) return setState(() => _errors = e);
      Navigator.pop(context, (_name.text.trim(), _address.text.trim()));
    },
    children: [
      Text(
        tr(
          'Họ tên (hoặc tên công ty) và địa chỉ được ghi vào văn bản hợp đồng. Lưu thay đổi tạo phiên bản mới, hai bên ký lại.',
          'Your full name (or company name) and address go into the contract text. Saving changes creates a new version that both parties sign again.',
        ),
        style: workspaceText(11.5),
      ),
      const SizedBox(height: 10),
      JobFieldLabel(
        tr('Họ tên / tên công ty', 'Full name / company name'),
        required: true,
      ),
      TextField(
        key: const Key('party-name'),
        controller: _name,
        maxLength: 200,
        decoration: _input(context, null, _errors['legal_name']),
      ),
      JobFieldLabel(tr('Địa chỉ', 'Address'), required: true),
      TextField(
        key: const Key('party-address'),
        controller: _address,
        maxLength: 300,
        maxLines: 2,
        decoration: _input(context, null, _errors['address']),
      ),
    ],
  );
}

/// A reason and its explanation (prefilled with the reason's sample).
Future<(String, String)?> askTermination(
  BuildContext context,
  PartyRole role,
) => _show(context, _TerminateSheet(role));

class _TerminateSheet extends StatefulWidget {
  const _TerminateSheet(this.role);
  final PartyRole role;

  @override
  State<_TerminateSheet> createState() => _TerminateSheetState();
}

class _TerminateSheetState extends State<_TerminateSheet> {
  final _text = TextEditingController();
  String _code = '';
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _Sheet(
    title: tr('Chấm dứt hợp đồng', 'End contract'),
    action: tr('Chấm dứt hợp đồng', 'End contract'),
    onAction: () {
      final e = validateTermination(widget.role, _code, _text.text);
      if (e.isNotEmpty) return setState(() => _errors = e);
      Navigator.pop(context, (_code, _text.text.trim()));
    },
    children: [
      Text(
        tr(
          'Chấm dứt là bước cuối, không hoàn tác được. Bên kia được báo và có thể gửi giải trình một lần.',
          'Ending is final and cannot be undone. The other party is notified and can send one response.',
        ),
        style: workspaceText(11.5),
      ),
      const SizedBox(height: 8),
      RadioGroup<String>(
        groupValue: _code,
        onChanged: (c) => setState(() {
          _code = c!;
          if (_text.text.trim().isEmpty) {
            _text.text = terminationReasons
                .firstWhere((r) => r.code == c)
                .sample;
          }
        }),
        child: Column(
          children: [
            for (final r in reasonsFor(widget.role))
              RadioListTile<String>(
                dense: true,
                contentPadding: EdgeInsets.zero,
                value: r.code,
                title: Text(r.label, style: workspaceText(12.5)),
              ),
          ],
        ),
      ),
      if (_errors['reason_code'] case final e?)
        Text(e, style: workspaceText(11).copyWith(color: Colors.red)),
      const SizedBox(height: 6),
      TextField(
        key: const Key('termination-text'),
        controller: _text,
        maxLines: 4,
        maxLength: maxTerminationText,
        decoration: _input(
          context,
          tr('Giải thích', 'Explanation'),
          _errors['explanation'],
        ),
      ),
    ],
  );
}

/// The freelancer's start day and a note.
Future<(String, String)?> askStartPlan(BuildContext context, ProgressView p) =>
    _show(context, _StartPlanSheet(p));

class _StartPlanSheet extends StatefulWidget {
  const _StartPlanSheet(this.p);
  final ProgressView p;

  @override
  State<_StartPlanSheet> createState() => _StartPlanSheetState();
}

class _StartPlanSheetState extends State<_StartPlanSheet> {
  final _note = TextEditingController();
  late String _day = widget.p.startMin;
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _Sheet(
    title: tr('Xác nhận ngày bắt đầu', 'Confirm start date'),
    action: tr('Xác nhận', 'Confirm'),
    onAction: () {
      final e = validateStartPlan(
        _day,
        _note.text,
        widget.p.startMin,
        widget.p.startMax,
      );
      if (e.isNotEmpty) return setState(() => _errors = e);
      Navigator.pop(context, (_day, _note.text.trim()));
    },
    children: [
      JobFieldLabel(tr('Ngày bắt đầu', 'Start date'), required: true),
      OutlinedButton.icon(
        key: const Key('start-day'),
        icon: const Icon(Icons.calendar_month_outlined, size: 18),
        label: Text(dmy(_day)),
        onPressed: () async {
          final d = await pickDay(
            context,
            min: widget.p.startMin,
            max: widget.p.startMax,
            initial: _day,
          );
          if (d != null) setState(() => _day = d);
        },
      ),
      if (_errors['start_date'] case final e?)
        Text(e, style: workspaceText(11).copyWith(color: Colors.red)),
      const SizedBox(height: 10),
      TextField(
        controller: _note,
        maxLines: 3,
        maxLength: maxProgressNote,
        decoration: _input(
          context,
          tr('Ghi chú (không bắt buộc)', 'Note (optional)'),
          _errors['note'],
        ),
      ),
    ],
  );
}

typedef ProgressInput = ({String note, String? expected, List<String> links});

Future<ProgressInput?> askProgress(BuildContext context) =>
    _show(context, const _ProgressSheet());

class _ProgressSheet extends StatefulWidget {
  const _ProgressSheet();

  @override
  State<_ProgressSheet> createState() => _ProgressSheetState();
}

class _ProgressSheetState extends State<_ProgressSheet> {
  final _note = TextEditingController();
  final _links = TextEditingController();
  String? _expected;
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _note.dispose();
    _links.dispose();
    super.dispose();
  }

  List<String> get _linkList => [
    for (final l in _links.text.split('\n'))
      if (l.trim().isNotEmpty) l.trim(),
  ];

  @override
  Widget build(BuildContext context) {
    final today = vnTodayYmd(DateTime.now());
    return _Sheet(
      title: tr('Cập nhật tiến độ', 'Progress update'),
      action: tr('Gửi cập nhật', 'Send update'),
      onAction: () {
        final e = validateProgress(
          _note.text,
          _expected,
          _linkList,
          DateTime.now(),
        );
        if (e.isNotEmpty) return setState(() => _errors = e);
        Navigator.pop(context, (
          note: _note.text.trim(),
          expected: _expected,
          links: _linkList,
        ));
      },
      children: [
        Wrap(
          spacing: 6,
          children: [
            for (final c in progressChips)
              ActionChip(
                label: Text(c.label, style: workspaceText(11.5)),
                onPressed: () => setState(() {
                  if (_note.text.trim().isEmpty) _note.text = c.text;
                  if (c.code == 'late') _expected = addDaysYmd(today, 2);
                }),
              ),
          ],
        ),
        const SizedBox(height: 8),
        TextField(
          key: const Key('progress-note'),
          controller: _note,
          maxLines: 3,
          maxLength: maxProgressNote,
          decoration: _input(
            context,
            tr('Công việc đang thế nào?', 'How is the work going?'),
            _errors['note'],
          ),
        ),
        Row(
          children: [
            Expanded(
              child: Text(
                _expected == null
                    ? tr(
                        'Ngày dự kiến xong (không bắt buộc)',
                        'Expected finish date (optional)',
                      )
                    : tr(
                        'Dự kiến xong: ${dmy(_expected!)}',
                        'Expected done: ${dmy(_expected!)}',
                      ),
                style: workspaceText(12),
              ),
            ),
            TextButton(
              onPressed: () async {
                final d = await pickDay(
                  context,
                  min: today,
                  max: addDaysYmd(today, 365),
                  initial: _expected,
                );
                if (d != null) setState(() => _expected = d);
              },
              child: Text(tr('Chọn ngày', 'Pick a date')),
            ),
          ],
        ),
        if (_errors['expected_date'] case final e?)
          Text(e, style: workspaceText(11).copyWith(color: Colors.red)),
        const SizedBox(height: 6),
        TextField(
          controller: _links,
          maxLines: 3,
          decoration: _input(
            context,
            tr(
              'Link https (mỗi dòng một link, tối đa 3)',
              'https links (one per line, up to 3)',
            ),
            _errors['links'],
          ),
        ),
      ],
    );
  }
}

/// The freelancer's delivery of one milestone: a note, links and files
/// uploaded to the milestone (scanned before they can go in).
Future<void> openDeliverySheet(
  BuildContext context, {
  required String contractId,
  required MilestoneDelivery milestone,
}) => _show(
  context,
  _DeliverySheet(contractId: contractId, milestone: milestone),
);

class _DeliverySheet extends ConsumerStatefulWidget {
  const _DeliverySheet({required this.contractId, required this.milestone});
  final String contractId;
  final MilestoneDelivery milestone;

  @override
  ConsumerState<_DeliverySheet> createState() => _DeliverySheetState();
}

class _DeliverySheetState extends ConsumerState<_DeliverySheet> {
  final _note = TextEditingController();
  final _links = TextEditingController();
  Map<String, String> _errors = const {};
  bool _busy = false;

  @override
  void dispose() {
    _note.dispose();
    _links.dispose();
    super.dispose();
  }

  int get _seq => widget.milestone.seq;
  ContractDetail get _detail =>
      ref.read(contractDetailProvider(widget.contractId).notifier);

  List<String> get _linkList => [
    for (final l in _links.text.split('\n'))
      if (l.trim().isNotEmpty) l.trim(),
  ];

  void _say(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  Future<void> _busyDo(Future<void> Function() f) async {
    setState(() => _busy = true);
    try {
      await f();
    } catch (e) {
      if (mounted) _say(contractErrorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addFiles() async {
    final files = await ref.read(pickFilesProvider)(
      extensions: deliveryExtensions,
    );
    if (files.isEmpty) return;
    await _busyDo(() async {
      final repo = ref.read(contractsRepositoryProvider);
      for (final f in files) {
        await repo.uploadDeliveryFile(widget.contractId, _seq, f.name, f.bytes);
      }
      await _detail.reload();
    });
  }

  @override
  Widget build(BuildContext context) {
    final view = ref.watch(contractDetailProvider(widget.contractId)).value;
    final pending = [
      for (final f in view?.deliveries?.pendingFiles ?? const <DeliveryFile>[])
        if (f.milestoneSeq == _seq) f,
    ];
    final ready = [
      for (final f in pending)
        if (f.ready) f.file.id,
    ];
    return _Sheet(
      title: tr(
        'Nộp bàn giao: ${widget.milestone.title}',
        'Submit delivery: ${widget.milestone.title}',
      ),
      action: tr('Nộp bàn giao', 'Submit delivery'),
      onAction: _busy
          ? null
          : () {
              final e = validateDelivery(_note.text, _linkList, ready.length);
              if (e.isNotEmpty) return setState(() => _errors = e);
              _busyDo(() async {
                await _detail.run(
                  (r) => r.deliver(
                    widget.contractId,
                    _seq,
                    _note.text,
                    _linkList,
                    ready,
                  ),
                );
                if (context.mounted) Navigator.pop(context);
              });
            },
      children: [
        TextField(
          key: const Key('delivery-note'),
          controller: _note,
          maxLines: 4,
          maxLength: maxDeliveryNote,
          decoration: _input(
            context,
            tr('Bạn bàn giao những gì?', 'What are you delivering?'),
            _errors['note'],
          ),
        ),
        TextField(
          key: const Key('delivery-links'),
          controller: _links,
          maxLines: 3,
          decoration: _input(
            context,
            tr(
              'Link https (mỗi dòng một link, tối đa 5)',
              'https links (one per line, up to 5)',
            ),
            _errors['links'],
          ),
        ),
        const SizedBox(height: 8),
        for (final f in pending)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.insert_drive_file_outlined),
            title: Text(f.file.filename, style: workspaceText(12)),
            subtitle: Text(
              f.rejected
                  ? tr('Bị từ chối', 'Rejected')
                  : f.ready
                  ? tr(
                      'Sẵn sàng · ${fileSize(f.file.sizeBytes)}',
                      'Ready · ${fileSize(f.file.sizeBytes)}',
                    )
                  : tr('Đang quét', 'Scanning'),
              style: workspaceText(10.5),
            ),
            trailing: IconButton(
              tooltip: tr(
                'Bỏ tệp ${f.file.filename}',
                'Remove file ${f.file.filename}',
              ),
              icon: const Icon(Icons.close_rounded, size: 18),
              onPressed: _busy
                  ? null
                  : () => _busyDo(() async {
                      await ref
                          .read(contractsRepositoryProvider)
                          .removeDeliveryFile(
                            widget.contractId,
                            _seq,
                            f.file.id,
                          );
                      await _detail.reload();
                    }),
            ),
          ),
        if (_errors['file_ids'] case final e?)
          Text(e, style: workspaceText(11).copyWith(color: Colors.red)),
        OutlinedButton.icon(
          key: const Key('delivery-add-files'),
          icon: const Icon(Icons.upload_file_rounded, size: 18),
          label: Text(
            tr(
              'Thêm tệp (PDF, PNG, JPG, WebP, DOCX)',
              'Add file (PDF, PNG, JPG, WebP, DOCX)',
            ),
          ),
          onPressed: _busy || pending.length >= maxDeliveryFiles
              ? null
              : _addFiles,
        ),
      ],
    );
  }
}

/// Download a delivery file and open it with the phone's default app.
Future<void> openDeliveryFile(
  WidgetRef ref,
  BuildContext context,
  String contractId,
  int seq,
  DeliveryFile f,
) async {
  try {
    final bytes = await ref
        .read(contractsRepositoryProvider)
        .deliveryFileBytes(contractId, seq, f.file.id);
    await ref.read(openBytesProvider)(f.file.filename, bytes);
  } catch (e) {
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(contractErrorText(e))));
    }
  }
}
