import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/asset_preview_repository.dart';

part 'asset_preview_providers.g.dart';

/// The Gateway when configured, otherwise no previews (demo).
@Riverpod(keepAlive: true)
AssetPreviewRepository assetPreviewRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiAssetPreviewRepository(ref.watch(apiClientProvider))
    : NoAssetPreviews();

@riverpod
Future<List<PublishedPreview>> assetPreviews(Ref ref, String assetId) =>
    ref.watch(assetPreviewRepositoryProvider).published(assetId);

/// A page key lives while its viewer is on screen; a closed viewer keeps none.
@riverpod
Future<String> previewKey(Ref ref, String assetId, String previewId) =>
    ref.watch(assetPreviewRepositoryProvider).session(assetId, previewId);
