import 'package:flutter/material.dart';

import '../../../../core/config/theme/ref_tokens.dart';
import '../../data/marketplace_preview.dart';

/// Placeholder for a listing without an approved preview image: the
/// template's thumbnail ground with the asset type icon. Swap for the image
/// (`PublicAsset.images`) when the API is wired.
class AssetThumb extends StatelessWidget {
  const AssetThumb(this.kind, {super.key, required this.scale});
  final AssetKind kind;
  final double scale;

  @override
  Widget build(BuildContext context) => ColoredBox(
        color: RefTokens.thumbBg,
        child: Center(
          child: Icon(kind.icon,
              size: 28 * scale, color: RefTokens.hint, semanticLabel: null),
        ),
      );
}
