import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/data/job_draft.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/contract_models.dart';
import '../data/contract_rules.dart';
import '../providers/contracts_providers.dart';
import 'widgets/contract_sheets.dart';
import '../../../core/config/app_prefs.dart';

/// The client's terms editor: rights, territory, portfolio and 1–5
/// milestones, checked like web `validateContract`. Saving a sent contract
/// takes it back to draft (a new version both sides sign again).
class ContractTermsScreen extends ConsumerWidget {
  const ContractTermsScreen({super.key, required this.contractId});
  final String contractId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(contractDetailProvider(contractId));
    return JobWorkspaceFrame(
      title: tr('Sửa điều khoản', 'Edit terms'),
      backFallback: RouteNames.contractPath(contractId),
      children: [
        AsyncView(
          value: value,
          onRetry: () => ref.invalidate(contractDetailProvider(contractId)),
          data: (v) => _TermsForm(view: v),
        ),
      ],
    );
  }
}

class _MilestoneFields {
  _MilestoneFields(Milestone m)
    : title = TextEditingController(text: m.title),
      amount = TextEditingController(
        text: m.amountVnd > 0 ? _dots(m.amountVnd) : '',
      ),
      due = m.dueDate,
      reviewDays = m.reviewDays,
      maxRevisions = m.maxRevisions;

  final TextEditingController title, amount;
  String due;
  int reviewDays, maxRevisions;

  Milestone get value => Milestone(
    title: title.text,
    amountVnd: parseMoney(amount.text) ?? 0,
    dueDate: due,
    reviewDays: reviewDays,
    maxRevisions: maxRevisions,
  );

  void dispose() {
    title.dispose();
    amount.dispose();
  }
}

String _dots(int v) =>
    v.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.');

class _TermsForm extends ConsumerStatefulWidget {
  const _TermsForm({required this.view});
  final ContractView view;

  @override
  ConsumerState<_TermsForm> createState() => _TermsFormState();
}

class _TermsFormState extends ConsumerState<_TermsForm> {
  late final c = widget.view.contract;
  late String _rights = c.rightsKind.isEmpty ? 'assignment' : c.rightsKind;
  late String _portfolio = c.portfolio.isEmpty ? 'allowed' : c.portfolio;
  late final _months = TextEditingController(
    text: c.licenseTermMonths > 0 ? '${c.licenseTermMonths}' : '',
  );
  late final _territory = TextEditingController(text: c.territory);
  late final _field = TextEditingController(text: c.field);
  late final _portfolioDays = TextEditingController(
    text: c.portfolioDays > 0 ? '${c.portfolioDays}' : '',
  );
  late final List<_MilestoneFields> _milestones = [
    for (final m in widget.view.milestones) _MilestoneFields(m),
  ];
  Map<String, String> _errors = const {};
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_months, _territory, _field, _portfolioDays]) {
      c.dispose();
    }
    for (final m in _milestones) {
      m.dispose();
    }
    super.dispose();
  }

  ContractTermsInput get _input => ContractTermsInput(
    rightsKind: _rights,
    licenseTermMonths: int.tryParse(_months.text) ?? 0,
    territory: _territory.text,
    field: _field.text,
    portfolio: _portfolio,
    portfolioDays: int.tryParse(_portfolioDays.text) ?? 0,
    milestones: [for (final m in _milestones) m.value],
  );

  Future<void> _save() async {
    final e = validateTerms(_input, DateTime.now());
    setState(() => _errors = e);
    if (e.isNotEmpty) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(contractDetailProvider(c.id).notifier)
          .run((r) => r.update(c.id, _input));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tr('Đã lưu điều khoản.', 'Terms saved.'))),
      );
      context.canPop()
          ? context.pop()
          : context.go(RouteNames.contractPath(c.id));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(contractErrorText(e))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  InputDecoration _deco(String key, {String? hint}) => JobsStyle.input(
    context,
    hint: hint,
  ).copyWith(errorText: _errors[key], errorMaxLines: 3, counterText: '');

  Widget _dropdown<T>(
    Key key,
    T value,
    Map<T, String> items,
    ValueChanged<T> onChanged,
  ) => DropdownButtonFormField<T>(
    key: key,
    initialValue: value,
    isExpanded: true,
    decoration: JobsStyle.input(context),
    items: [
      for (final e in items.entries)
        DropdownMenuItem(
          value: e.key,
          child: Text(e.value, style: JobsStyle.text(12.5)),
        ),
    ],
    onChanged: (v) => setState(() => onChanged(v as T)),
  );

  @override
  Widget build(BuildContext context) {
    const gap = SizedBox(height: 12);
    final today = vnTodayYmd(DateTime.now());
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (c.status == ContractStatus.sent)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Text(
              tr(
                'Hợp đồng đã gửi: lưu thay đổi đưa hợp đồng về nháp, hai bên ký lại phiên bản mới.',
                'The contract was sent: saving changes returns it to draft and both parties sign the new version again.',
              ),
              style: workspaceText(11.5),
            ),
          ),
        JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              JobFieldLabel(
                tr('Quyền đối với sản phẩm', 'Rights to the work'),
                required: true,
              ),
              _dropdown(
                const Key('terms-rights'),
                _rights,
                rightsLabels,
                (v) => _rights = v,
              ),
              if (_rights != 'assignment') ...[
                gap,
                JobFieldLabel(
                  tr('Thời hạn license (tháng)', 'License term (months)'),
                  required: true,
                ),
                TextField(
                  key: const Key('terms-months'),
                  controller: _months,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: _deco('license_term_months', hint: '1–120'),
                ),
              ],
              gap,
              JobFieldLabel(tr('Lãnh thổ', 'Territory'), required: true),
              TextField(
                key: const Key('terms-territory'),
                controller: _territory,
                maxLength: 100,
                decoration: _deco(
                  'territory',
                  hint: tr('Việt Nam, Toàn cầu…', 'Vietnam, Worldwide…'),
                ),
              ),
              gap,
              JobFieldLabel(tr('Lĩnh vực', 'Field of use')),
              TextField(
                controller: _field,
                maxLength: 200,
                decoration: _deco('field'),
              ),
              gap,
              const JobFieldLabel('Portfolio', required: true),
              _dropdown(
                const Key('terms-portfolio'),
                _portfolio,
                portfolioLabels,
                (v) => _portfolio = v,
              ),
              if (_portfolio == 'after_days') ...[
                gap,
                JobFieldLabel(
                  tr('Sau bao nhiêu ngày', 'After how many days'),
                  required: true,
                ),
                TextField(
                  controller: _portfolioDays,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: _deco('portfolio_days', hint: '1–365'),
                ),
              ],
            ],
          ),
        ),
        gap,
        for (final (i, m) in _milestones.indexed) ...[
          JobPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Milestone ${i + 1}',
                        style: workspaceText(13, strong: true),
                      ),
                    ),
                    if (_milestones.length > 1)
                      IconButton(
                        tooltip: tr(
                          'Xoá milestone ${i + 1}',
                          'Remove milestone ${i + 1}',
                        ),
                        icon: const Icon(Icons.delete_outline_rounded),
                        onPressed: () =>
                            setState(() => _milestones.removeAt(i).dispose()),
                      ),
                  ],
                ),
                JobFieldLabel(tr('Tên', 'Name'), required: true),
                TextField(
                  key: Key('milestone-$i-title'),
                  controller: m.title,
                  maxLength: 120,
                  decoration: _deco('milestones.$i.title'),
                ),
                gap,
                JobFieldLabel(
                  tr('Số tiền (VND)', 'Amount (VND)'),
                  required: true,
                ),
                TextField(
                  key: Key('milestone-$i-amount'),
                  controller: m.amount,
                  keyboardType: TextInputType.number,
                  inputFormatters: [
                    FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
                  ],
                  decoration: _deco(
                    'milestones.$i.amount_vnd',
                    hint: tr('Từ 100.000', 'From 100,000'),
                  ),
                ),
                gap,
                JobFieldLabel(tr('Hạn', 'Due'), required: true),
                OutlinedButton.icon(
                  key: Key('milestone-$i-due'),
                  icon: const Icon(Icons.calendar_month_outlined, size: 18),
                  label: Text(
                    m.due.isEmpty ? tr('Chọn ngày', 'Pick a date') : dmy(m.due),
                  ),
                  onPressed: () async {
                    final d = await pickDay(
                      context,
                      min: today,
                      max: addDaysYmd(today, 730),
                      initial: m.due,
                    );
                    if (d != null) setState(() => m.due = d);
                  },
                ),
                if (_errors['milestones.$i.due_date'] case final e?)
                  Text(e, style: workspaceText(11).copyWith(color: Colors.red)),
                gap,
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          JobFieldLabel(tr('Ngày nghiệm thu', 'Review days')),
                          _dropdown(
                            Key('milestone-$i-review'),
                            m.reviewDays.clamp(3, 14),
                            {
                              for (var d = 3; d <= 14; d++)
                                d: tr('$d ngày', '$d days'),
                            },
                            (v) => m.reviewDays = v,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          JobFieldLabel(tr('Số lần sửa', 'Revisions')),
                          _dropdown(
                            Key('milestone-$i-revisions'),
                            m.maxRevisions.clamp(0, 3),
                            {
                              for (var n = 0; n <= 3; n++)
                                n: tr('$n lần', '$n times'),
                            },
                            (v) => m.maxRevisions = v,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          gap,
        ],
        if (_errors['milestones'] case final e?)
          Text(e, style: workspaceText(11).copyWith(color: Colors.red)),
        if (_milestones.length < 5)
          JobAction(
            label: tr('Thêm milestone', 'Add milestone'),
            outlined: true,
            icon: Icons.add_rounded,
            onPressed: () => setState(
              () => _milestones.add(
                _MilestoneFields(
                  Milestone(
                    title: '',
                    amountVnd: 0,
                    dueDate: _milestones.lastOrNull?.due ?? '',
                  ),
                ),
              ),
            ),
          ),
        gap,
        JobAction(
          key: const Key('terms-save'),
          label: tr('Lưu điều khoản', 'Save terms'),
          onPressed: _busy ? null : _save,
        ),
      ],
    );
  }
}
