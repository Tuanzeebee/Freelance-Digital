import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../data/asset_preview_repository.dart';
import '../../providers/asset_preview_providers.dart';
import '../../../../core/config/app_prefs.dart';

const _ink = AppColors.gradientDarkStart;

/// Same words as web `PREVIEW_NOTE` and `CONVERTED_NOTE` (lib/previews.ts).
String get previewNote => tr(
  'Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình.',
  'Previews are watermarked. Watermarks and download limits do not stop screenshots or screen recording.',
);
String get convertedNote => tr(
  'Prova đã chuyển tài liệu này sang PDF để xem trước. Font và bố cục có thể khác bản gốc.',
  'Prova converted this document to PDF for the preview. Fonts and layout may differ from the original.',
);

String _title(PreviewKind kind) => switch (kind) {
  PreviewKind.images => tr('Ảnh xem trước', 'Preview images'),
  PreviewKind.pdf => tr('Tài liệu PDF', 'PDF document'),
  PreviewKind.office => tr(
    'Tài liệu văn phòng (đã chuyển đổi)',
    'Office document (converted)',
  ),
};

/// Read-only viewer of the watermarked pages a seller published (D-23 R-4).
/// Nothing at all while there is none, while loading, or if it fails: a
/// preview is never required to read a listing.
class AssetPreviewPages extends ConsumerWidget {
  const AssetPreviewPages({super.key, required this.assetId});
  final String assetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(assetPreviewsProvider(assetId)).value ?? const [];
    if (list.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final p in list) ...[
          Semantics(
            header: true,
            child: AppText.label(
              _title(p.kind),
              color: _ink,
              weight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 6),
          _Pager(assetId: assetId, preview: p),
          if (p.kind == PreviewKind.office) ...[
            const SizedBox(height: 6),
            _Note(Icons.sync_alt_rounded, convertedNote),
          ],
          const SizedBox(height: 14),
        ],
        _Note(Icons.verified_user_outlined, previewNote),
      ],
    );
  }
}

class _Note extends StatelessWidget {
  const _Note(this.icon, this.text);
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(icon, size: 15, color: AppColors.textSecondary),
      const SizedBox(width: 6),
      Expanded(child: AppText.bodySM(text)),
    ],
  );
}

class _Pager extends ConsumerStatefulWidget {
  const _Pager({required this.assetId, required this.preview});
  final String assetId;
  final PublishedPreview preview;

  @override
  ConsumerState<_Pager> createState() => _PagerState();
}

class _PagerState extends ConsumerState<_Pager> {
  static const _maxHeight = 440.0;
  int _at = 0;

  void _renew() =>
      ref.invalidate(previewKeyProvider(widget.assetId, widget.preview.id));

  @override
  Widget build(BuildContext context) {
    final p = widget.preview;
    final repo = ref.watch(assetPreviewRepositoryProvider);
    final key = ref.watch(previewKeyProvider(widget.assetId, p.id));
    final first = p.pages.first;
    final ratio = first.w > 0 && first.h > 0 ? first.w / first.h : 4 / 3;
    // A portrait page would fill the whole product page: the frame stops at
    // _maxHeight and the page is fitted inside it.
    return LayoutBuilder(
      builder: (_, box) => ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: ColoredBox(
          color: AppColors.surfaceSecondary,
          child: SizedBox(
            height: (box.maxWidth / ratio).clamp(0, _maxHeight).toDouble(),
            child: switch (key) {
              AsyncData(value: final k) => Stack(
                children: [
                  PageView.builder(
                    itemCount: p.pages.length,
                    onPageChanged: (i) => setState(() => _at = i),
                    itemBuilder: (_, i) => Image.network(
                      repo.pageUrl(widget.assetId, p.id, p.pages[i].n, k),
                      fit: BoxFit.contain,
                      semanticLabel: 'Trang ${i + 1} / ${p.pages.length}',
                      // The server sends no-store and keys live 15 minutes: no disk cache.
                      errorBuilder: (_, _, _) => _Refused(onRenew: _renew),
                    ),
                  ),
                  Positioned(
                    right: 8,
                    bottom: 8,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: AppColors.surface.withValues(alpha: 0.9),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        child: AppText.mono('${_at + 1} / ${p.pages.length}'),
                      ),
                    ),
                  ),
                ],
              ),
              AsyncError() => _Refused(onRenew: _renew),
              _ => const Center(
                child: SizedBox.square(
                  dimension: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            },
          ),
        ),
      ),
    );
  }
}

/// The key expired or was revoked (the seller unpublished, a moderator
/// disabled): one tap asks for a new one.
class _Refused extends StatelessWidget {
  const _Refused({required this.onRenew});
  final VoidCallback onRenew;

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        AppText.bodySM(
          tr(
            'Phiên xem đã hết hạn hoặc bị thu hồi.',
            'The preview session expired or was revoked.',
          ),
        ),
        TextButton(
          onPressed: onRenew,
          child: Text(tr('Xem tiếp', 'Continue viewing')),
        ),
      ],
    ),
  );
}
