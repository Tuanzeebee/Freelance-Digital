import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../orders/data/orders_store.dart';
import '../data/payout_repository.dart';
import '../providers/payout_providers.dart';
import 'widgets/account_settings_ui.dart';

/// T10: the bank account sales are paid into (one per seller).
class PayoutAccountScreen extends ConsumerStatefulWidget {
  const PayoutAccountScreen({super.key, required this.inbox});
  final InboxPreview inbox;

  @override
  ConsumerState<PayoutAccountScreen> createState() =>
      _PayoutAccountScreenState();
}

class _PayoutAccountScreenState extends ConsumerState<PayoutAccountScreen> {
  final _number = TextEditingController();
  final _name = TextEditingController();
  String _bin = '';
  bool _editing = false, _busy = false;
  String? _error;

  @override
  void dispose() {
    _number.dispose();
    _name.dispose();
    super.dispose();
  }

  void _say(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    final error = validatePayout(_bin, _number.text, _name.text);
    if (error != null) return setState(() => _error = error);
    setState(() => _busy = true);
    try {
      await ref
          .read(payoutRepositoryProvider)
          .setBank(_bin, _number.text, _name.text);
      ref.invalidate(payoutBankProvider);
      if (!mounted) return;
      setState(() {
        _editing = false;
        _error = null;
        _number.clear();
        _name.clear();
      });
      _say('Đã lưu tài khoản nhận tiền.');
    } on Object catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _delete(PayoutAccount a) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Gỡ tài khoản nhận tiền?'),
        content: const Text(
          'Tiền bán hàng sẽ chờ đến khi bạn thêm tài khoản mới.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(d, false),
            child: const Text('Huỷ'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(d, true),
            child: const Text('Gỡ'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await ref.read(payoutRepositoryProvider).delete(a.id);
      ref.invalidate(payoutBankProvider);
      if (mounted) _say('Đã gỡ tài khoản nhận tiền.');
    } on Object catch (e) {
      if (mounted) _say(errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(payoutBankProvider);
    final current = value.value;
    final form = _editing || (value.hasValue && current == null);
    return AccountSettingsFrame(
      inbox: widget.inbox,
      title: 'Tài khoản nhận tiền',
      description:
          'Tiền bán hàng (VND) được chuyển vào tài khoản ngân hàng này sau khi đơn hoàn tất.',
      footer: form
          ? AccountAction('Lưu tài khoản', onPressed: _busy ? null : _save)
          : null,
      child: AsyncView(
        value: value,
        onRetry: () => ref.invalidate(payoutBankProvider),
        data: (a) => form ? _form(a) : _current(a!),
      ),
    );
  }

  Widget _current(PayoutAccount a) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: AccountPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            vietQrBanks[a.bankBin] ?? 'Ngân hàng ${a.bankBin}',
            style: AppTypography.headingMD,
          ),
          Text('•••• ${a.last4}', style: AppTypography.labelLG),
          Text(a.accountName, style: AppTypography.bodySM),
          const SizedBox(height: 8),
          Row(
            children: [
              TextButton(
                onPressed: () => setState(() => _editing = true),
                child: const Text('Đổi tài khoản'),
              ),
              TextButton(onPressed: () => _delete(a), child: const Text('Gỡ')),
            ],
          ),
        ],
      ),
    ),
  );

  Widget _form(PayoutAccount? a) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: 12),
      DropdownButtonFormField<String>(
        key: const Key('payout-bank'),
        initialValue: _bin.isEmpty ? null : _bin,
        isExpanded: true,
        decoration: accountField(hint: 'Ngân hàng'),
        items: [
          for (final b in vietQrBanks.entries)
            DropdownMenuItem(value: b.key, child: Text(b.value)),
        ],
        onChanged: (v) => setState(() => _bin = v ?? ''),
      ),
      const SizedBox(height: 10),
      TextField(
        key: const Key('payout-number'),
        controller: _number,
        keyboardType: TextInputType.number,
        inputFormatters: [
          FilteringTextInputFormatter.digitsOnly,
          LengthLimitingTextInputFormatter(19),
        ],
        decoration: accountField(hint: 'Số tài khoản'),
      ),
      const SizedBox(height: 10),
      TextField(
        key: const Key('payout-name'),
        controller: _name,
        textCapitalization: TextCapitalization.characters,
        decoration: accountField(hint: 'Tên chủ tài khoản (như trên thẻ)'),
      ),
      const SizedBox(height: 8),
      const Text(
        'Để an toàn, đổi tài khoản cần phiên vừa đăng nhập bằng mã email hoặc mã 2FA (trong 15 phút).',
        style: AppTypography.bodySM,
      ),
      if (_error case final e?) ...[
        const SizedBox(height: 8),
        Text(e, style: AppTypography.bodySM.copyWith(color: AppColors.error)),
      ],
      if (a != null)
        TextButton(
          onPressed: () => setState(() {
            _editing = false;
            _error = null;
          }),
          child: const Text('Giữ tài khoản cũ'),
        ),
    ],
  );
}
