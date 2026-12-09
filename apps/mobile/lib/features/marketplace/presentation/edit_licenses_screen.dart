import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/license_rules.dart';
import '../data/seller_repository.dart';
import '../providers/seller_providers.dart';
import '../../../core/config/app_prefs.dart';

const _maxPriceVnd = 1000000000000;
String get _title => tr('Sửa giá theo gói', 'Edit prices by tier');
String get _webOnly => tr('Quản lý trên web', 'Manage on the web');

/// Prices and availability of an asset's license tiers (ADR-050). Slots and
/// the exclusive license stay on the web.
class EditLicensesScreen extends ConsumerWidget {
  const EditLicensesScreen({super.key, required this.assetId});
  final String assetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final assets = ref.watch(myAssetsProvider);
    final asset = assets.value?.items.where((a) => a.id == assetId).firstOrNull;
    if (asset != null) {
      // A reloaded asset has a new ETag and starts a clean form.
      return _LicensesForm(key: ValueKey(asset.etag), asset: asset);
    }
    return JobWorkspaceFrame(
      title: _title,
      backFallback: RouteNames.myAssets,
      children: [
        AsyncView(
          value: assets,
          onRetry: () => ref.invalidate(myAssetsProvider),
          data: (_) => JobPanel(
            child: Text(
              tr(
                'Không tìm thấy tài sản này trong danh sách của bạn.',
                'This asset is not in your list.',
              ),
              style: workspaceText(12),
            ),
          ),
        ),
      ],
    );
  }
}

class _Draft {
  const _Draft({required this.on, this.price});
  final bool on;
  final int? price;
}

class _LicensesForm extends ConsumerStatefulWidget {
  const _LicensesForm({super.key, required this.asset});
  final SellerAsset asset;

  @override
  ConsumerState<_LicensesForm> createState() => _LicensesFormState();
}

class _LicensesFormState extends ConsumerState<_LicensesForm> {
  late final Map<String, _Draft> _drafts = {
    for (final tier in licenseTiers)
      tier: _Draft(on: _saved(tier) != null, price: _saved(tier)?.priceVnd),
  };
  final _rowErrors = <String, String>{};
  bool _warranty = false;
  bool _saving = false;
  bool _stale = false;
  String? _error;

  SellerLicense? _saved(String tier) =>
      widget.asset.licenses.where((l) => l.tier == tier).firstOrNull;

  bool _exclusive(String tier) =>
      tier == 'extended' && _saved(tier)?.slots == 1;

  /// Mobile cannot set slots, so it cannot add an Extended license either.
  bool _webManaged(String tier) =>
      _exclusive(tier) || (tier == 'extended' && _saved(tier) == null);

  int get _onCount => _drafts.values.where((d) => d.on).length;

  bool get _changed => licenseTiers.any((tier) {
    final saved = _saved(tier);
    final draft = _drafts[tier]!;
    return draft.on != (saved != null) ||
        (draft.on && draft.price != saved?.priceVnd);
  });

  List<SellerLicense> get _result => [
    for (final tier in licenseTiers)
      if (_drafts[tier]!.on)
        (_saved(tier) ??
                SellerLicense(tier: tier, priceVnd: _drafts[tier]!.price!))
            .withPrice(_drafts[tier]!.price!),
  ];

  void _set(String tier, _Draft draft) => setState(() {
    _drafts[tier] = draft;
    _rowErrors.remove(tier);
    _error = null;
  });

  Future<int?> _askPrice(String tier) => showModalBottomSheet<int>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _PriceSheet(tier: tier, price: _drafts[tier]!.price),
  );

  Future<void> _editPrice(String tier) async {
    final price = await _askPrice(tier);
    if (price != null && mounted) {
      _set(tier, _Draft(on: _drafts[tier]!.on, price: price));
    }
  }

  Future<void> _toggle(String tier, bool on) async {
    final draft = _drafts[tier]!;
    if (on && draft.price == null) {
      final price = await _askPrice(tier);
      if (price != null && mounted) _set(tier, _Draft(on: true, price: price));
      return;
    }
    _set(tier, _Draft(on: on, price: draft.price));
  }

  Future<void> _save() async {
    final sent = _result;
    setState(() {
      _saving = true;
      _stale = false;
      _error = null;
      _rowErrors.clear();
    });
    try {
      await ref.read(sellerRepositoryProvider).setLicenses(widget.asset, sent);
      if (!mounted) return;
      ref.invalidate(myAssetsProvider);
      context.pop(true);
    } on Object catch (e) {
      if (mounted) setState(() => _showError(e, sent));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showError(Object e, List<SellerLicense> sent) {
    if (e is ApiException && e.code == 'PRECONDITION_FAILED') {
      _stale = true;
      return;
    }
    final field = e is ApiException ? '${e.details['field'] ?? ''}' : '';
    final row = RegExp(r'^licenses\[(\d+)\]\.(\w+)$').firstMatch(field);
    final index = int.tryParse(row?.group(1) ?? '');
    if (index != null && index < sent.length) {
      _rowErrors[sent[index].tier] = row!.group(2) == 'price_vnd'
          ? tr('Giá này chưa hợp lệ.', 'This price is not valid.')
          : tr(
              'Gói này cần được sửa trên web.',
              'This tier has to be edited on the web.',
            );
    } else if (field == 'rights_warranty') {
      _warranty = false;
      _error = tr(
        'Hãy xác nhận cam kết quyền bán.',
        'Please confirm you have the right to sell.',
      );
    } else {
      _error = errorText(e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canSave = _changed && _warranty && !_saving && _onCount > 0;
    return JobWorkspaceFrame(
      title: _title,
      subtitle: widget.asset.title,
      backFallback: RouteNames.myAssets,
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_stale) ...[
            Text(
              tr(
                'Tài sản vừa thay đổi. Tải lại để xem bản mới nhất.',
                'The asset just changed. Reload to see the latest version.',
              ),
              style: AppTypography.bodySM.copyWith(color: AppColors.error),
            ),
            TextButton(
              onPressed: () => ref.invalidate(myAssetsProvider),
              child: Text(tr('Tải lại', 'Reload')),
            ),
          ],
          if (_error case final error?)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: Text(
                error,
                style: AppTypography.bodySM.copyWith(color: AppColors.error),
              ),
            ),
          FilledButton(
            onPressed: canSave ? _save : null,
            child: Text(tr('Lưu thay đổi', 'Save changes')),
          ),
        ],
      ),
      children: [
        for (final tier in licenseTiers)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: _row(tier),
          ),
        if (_onCount == 1)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Text(
              tr(
                'Cần giữ ít nhất một gói đang bật.',
                'Keep at least one tier turned on.',
              ),
              style: workspaceText(12),
            ),
          ),
        CheckboxListTile(
          key: const Key('license-warranty'),
          value: _warranty,
          onChanged: _saving
              ? null
              : (v) => setState(() => _warranty = v ?? false),
          controlAffinity: ListTileControlAffinity.leading,
          contentPadding: EdgeInsets.zero,
          title: Text(
            tr(
              'Tôi cam kết là tác giả, chủ sở hữu hoặc được phép cấp phép tài sản này, và các giấy phép trên là đúng.',
              'I confirm I am the author or owner of this asset, or am allowed to license it, and the licenses above are correct.',
            ),
            style: workspaceText(12),
          ),
        ),
      ],
    );
  }

  Widget _row(String tier) {
    final draft = _drafts[tier]!;
    final saved = _saved(tier);
    final managed = _webManaged(tier);
    final price = draft.price;
    final detail = [
      if (draft.on && price != null)
        formatVnd(price)
      else
        tr('Đang tắt', 'Off'),
      if (_exclusive(tier))
        tr('Độc quyền', 'Exclusive')
      else if (draft.on && saved?.slots != null)
        tr('${saved!.slots} suất', '${saved.slots} slots'),
    ].join(', ');
    final texts = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(tierName(tier), style: workspaceText(13, strong: true)),
        Text(detail, style: workspaceText(12)),
        if (managed) Text(_webOnly, style: workspaceText(11)),
        if (!draft.on && tier == 'extended' && saved != null)
          Text(
            tr(
              'Sau khi lưu, gói này chỉ bật lại được trên web.',
              'After saving, this tier can only be turned back on on the web.',
            ),
            style: workspaceText(11),
          ),
        if (_rowErrors[tier] case final error?)
          Text(
            error,
            style: AppTypography.bodySM.copyWith(color: AppColors.error),
          ),
      ],
    );
    return JobPanel(
      child: Row(
        children: [
          if (managed)
            const SizedBox(
              width: 52,
              child: Icon(Icons.lock_outline_rounded, size: 20),
            )
          else
            Semantics(
              label: tr(
                'Bật gói ${tierName(tier)}',
                'Turn on the ${tierName(tier)} tier',
              ),
              child: Switch(
                key: Key('license-switch-$tier'),
                value: draft.on,
                onChanged: _saving || (draft.on && _onCount == 1)
                    ? null
                    : (on) => _toggle(tier, on),
              ),
            ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: managed
                ? texts
                : InkWell(
                    key: Key('license-row-$tier'),
                    onTap: _saving ? null : () => _editPrice(tier),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 48),
                      child: Row(
                        children: [
                          Expanded(child: texts),
                          const Icon(Icons.chevron_right_rounded),
                        ],
                      ),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _PriceSheet extends StatefulWidget {
  const _PriceSheet({required this.tier, this.price});
  final String tier;
  final int? price;

  @override
  State<_PriceSheet> createState() => _PriceSheetState();
}

class _PriceSheetState extends State<_PriceSheet> {
  late final _input = TextEditingController(
    text: widget.price?.toString() ?? '',
  );
  String? _error;

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _apply() {
    final price = int.tryParse(_input.text);
    if (price == null || price < 1 || price > _maxPriceVnd) {
      setState(
        () => _error = tr(
          'Nhập giá từ 1đ đến 1.000 tỷ đồng.',
          'Enter a price from 1 VND to 1,000 billion VND.',
        ),
      );
      return;
    }
    Navigator.pop(context, price);
  }

  Widget _rights(String title, List<String> items) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.md),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: AppTypography.labelLG),
        for (final item in items) Text(item, style: AppTypography.bodySM),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final rights = tierRights(widget.tier);
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.xl,
        0,
        AppSpacing.xl,
        AppSpacing.xl + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(tierName(widget.tier), style: AppTypography.headingLG),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('license-price'),
            controller: _input,
            autofocus: true,
            keyboardType: TextInputType.number,
            inputFormatters: [
              FilteringTextInputFormatter.digitsOnly,
              LengthLimitingTextInputFormatter(13),
            ],
            decoration: InputDecoration(
              labelText: tr('Giá bán (VND)', 'Price (VND)'),
              errorText: _error,
              errorMaxLines: 2,
            ),
          ),
          _rights(tr('Người mua được', 'Buyers can'), rights.can),
          _rights(tr('Người mua không được', 'Buyers cannot'), rights.cannot),
          const SizedBox(height: AppSpacing.lg),
          FilledButton(
            onPressed: _apply,
            child: Text(tr('Áp dụng giá', 'Apply price')),
          ),
        ],
      ),
    );
  }
}
