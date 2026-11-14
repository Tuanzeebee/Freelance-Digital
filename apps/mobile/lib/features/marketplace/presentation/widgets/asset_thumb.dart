import 'package:flutter/material.dart';

import '../../../../core/config/theme/ref_tokens.dart';
import '../../data/marketplace_preview.dart';

/// Preview artwork with a category placeholder for listings without media.
class AssetThumb extends StatelessWidget {
  const AssetThumb(
    this.kind, {
    super.key,
    required this.scale,
    this.coverAsset,
    this.fit = BoxFit.fill,
  });
  final AssetKind kind;
  final double scale;
  final String? coverAsset;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    final placeholder = ColoredBox(
      color: RefTokens.thumbBg,
      child: Center(
        child: Icon(kind.icon, size: 28 * scale, color: RefTokens.iconMuted),
      ),
    );
    final cover = coverAsset;
    return cover == null
        ? placeholder
        : Image.asset(
            cover,
            fit: fit,
            excludeFromSemantics: true,
            errorBuilder: (_, __, ___) => placeholder,
          );
  }
}
