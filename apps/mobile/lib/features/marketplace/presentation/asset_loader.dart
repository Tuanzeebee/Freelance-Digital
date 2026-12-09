import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../data/marketplace_preview.dart';
import '../providers/market_providers.dart';
import '../../../core/config/app_prefs.dart';

/// Reads one listing for a route (product page, checkout); loading and
/// errors get a plain page with Back.
class AssetLoader extends ConsumerWidget {
  const AssetLoader({super.key, required this.assetId, required this.builder});
  final String assetId;
  final Widget Function(MarketAsset asset) builder;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(marketAssetProvider(assetId));
    if (value case AsyncData(:final value)) return builder(value);
    return Scaffold(
      backgroundColor: AppColors.surfaceSecondary,
      appBar: AppBar(
        backgroundColor: AppColors.surfaceSecondary,
        leading: IconButton(
          tooltip: tr('Quay lại', 'Back'),
          icon: const Icon(Icons.arrow_back_rounded),
          onPressed: () => context.canPop()
              ? context.pop()
              : context.go(RouteNames.marketplace),
        ),
      ),
      body: AsyncView(
        value: value,
        onRetry: () => ref.invalidate(marketAssetProvider(assetId)),
        data: (_) => const SizedBox.shrink(),
      ),
    );
  }
}
