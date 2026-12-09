import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/seller_repository.dart';
import '../providers/seller_providers.dart';
import '../../../core/config/app_prefs.dart';

String get _screenTitle => tr('Sửa thông tin', 'Edit details');
String get _titleError => tr(
  'Tiêu đề cần từ 5 đến 120 ký tự.',
  'The title needs 5 to 120 characters.',
);
String get _descriptionError => tr(
  'Mô tả tối đa 5000 ký tự.',
  'The description can have at most 5000 characters.',
);

/// An asset's title and description. Files and images stay on the web.
class EditAssetScreen extends ConsumerWidget {
  const EditAssetScreen({super.key, required this.assetId});
  final String assetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final assets = ref.watch(myAssetsProvider);
    final asset = assets.value?.items.where((a) => a.id == assetId).firstOrNull;
    if (asset != null) {
      return _AssetForm(key: ValueKey(asset.etag), asset: asset);
    }
    return JobWorkspaceFrame(
      title: _screenTitle,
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

class _AssetForm extends ConsumerStatefulWidget {
  const _AssetForm({super.key, required this.asset});
  final SellerAsset asset;

  @override
  ConsumerState<_AssetForm> createState() => _AssetFormState();
}

class _AssetFormState extends ConsumerState<_AssetForm> {
  late final _title = TextEditingController(text: widget.asset.title);
  late final _description = TextEditingController(
    text: widget.asset.description,
  );
  String? _titleProblem, _descriptionProblem, _error;
  bool _saving = false;
  bool _stale = false;

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    super.dispose();
  }

  String get _newTitle => _title.text.trim();
  String get _newDescription => _description.text.trim();

  bool get _changed =>
      _newTitle != widget.asset.title.trim() ||
      _newDescription != widget.asset.description.trim();

  Future<void> _save() async {
    final titleLength = _newTitle.runes.length;
    setState(() {
      _titleProblem = titleLength < 5 || titleLength > 120 ? _titleError : null;
      _descriptionProblem = _newDescription.runes.length > 5000
          ? _descriptionError
          : null;
      _error = null;
      _stale = false;
    });
    if (_titleProblem != null || _descriptionProblem != null) return;
    setState(() => _saving = true);
    try {
      await ref
          .read(sellerRepositoryProvider)
          .setDetails(
            widget.asset,
            title: _newTitle == widget.asset.title.trim() ? null : _newTitle,
            description: _newDescription == widget.asset.description.trim()
                ? null
                : _newDescription,
          );
      if (!mounted) return;
      ref.invalidate(myAssetsProvider);
      context.pop(true);
    } on Object catch (e) {
      if (mounted) setState(() => _showError(e));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showError(Object e) {
    if (e is! ApiException) {
      _error = errorText(e);
    } else if (e.code == 'PRECONDITION_FAILED') {
      _stale = true;
    } else if (e.details['field'] == 'title') {
      _titleProblem = _titleError;
    } else if (e.details['field'] == 'description') {
      _descriptionProblem = _descriptionError;
    } else {
      _error = errorText(e);
    }
  }

  @override
  Widget build(BuildContext context) => JobWorkspaceFrame(
    title: _screenTitle,
    subtitle: tr(
      'Ảnh và file được thay trên web',
      'Images and files are replaced on the web',
    ),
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
          onPressed: _changed && !_saving ? _save : null,
          child: Text(tr('Lưu thông tin', 'Save details')),
        ),
      ],
    ),
    children: [
      TextField(
        key: const Key('asset-title'),
        controller: _title,
        enabled: !_saving,
        maxLength: 120,
        decoration: InputDecoration(
          labelText: tr('Tiêu đề', 'Title'),
          errorText: _titleProblem,
        ),
        onChanged: (_) => setState(() => _titleProblem = null),
      ),
      const SizedBox(height: AppSpacing.md),
      TextField(
        key: const Key('asset-description'),
        controller: _description,
        enabled: !_saving,
        minLines: 5,
        maxLines: 12,
        maxLength: 5000,
        keyboardType: TextInputType.multiline,
        decoration: InputDecoration(
          labelText: tr('Mô tả', 'Description'),
          alignLabelWithHint: true,
          errorText: _descriptionProblem,
        ),
        onChanged: (_) => setState(() => _descriptionProblem = null),
      ),
    ],
  );
}
