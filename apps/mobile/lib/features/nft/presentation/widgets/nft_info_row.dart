import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_typography.dart';

/// One row inside the NFT asset-info card.
///
/// Renders `label` on the left (bodyMD secondary) and an arbitrary `value`
/// widget on the right. Use the small factory constructors for common
/// label/value combinations (text, mono+copy, polygon badge).
class NftInfoRow extends StatelessWidget {
  const NftInfoRow({
    super.key,
    required this.label,
    required this.value,
  });

  final String label;
  final Widget value;

  /// Plain text value (default styling).
  factory NftInfoRow.text({
    required String label,
    required String value,
  }) {
    return NftInfoRow(
      label: label,
      value: Text(
        value,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        textAlign: TextAlign.right,
        style: AppTypography.labelLG.copyWith(fontSize: 13),
      ),
    );
  }

  /// Monospaced value with a trailing copy icon (token id, tx hash, …).
  factory NftInfoRow.mono({
    required String label,
    required String value,
  }) {
    return NftInfoRow(
      label: label,
      value: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Flexible(
            child: Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.mono.copyWith(fontSize: 13),
            ),
          ),
          const SizedBox(width: 6),
          const Icon(
            Icons.copy_outlined,
            size: 14,
            color: AppColors.textHint,
          ),
        ],
      ),
    );
  }

  /// Blockchain badge with the Polygon mark + primary-coloured label.
  factory NftInfoRow.blockchain({
    required String label,
    required String chain,
  }) {
    return NftInfoRow(
      label: label,
      value: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Container(
            width: 18,
            height: 18,
            decoration: const BoxDecoration(
              color: Color(0xFF8247E5), // Polygon brand violet.
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: const Icon(
              Icons.hexagon_outlined,
              size: 12,
              color: Colors.white,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            chain,
            style: AppTypography.labelLG.copyWith(
              color: AppColors.primary,
              fontSize: 13,
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          Expanded(
            child: Text(
              label,
              style: AppTypography.bodyMD.copyWith(fontSize: 13),
            ),
          ),
          const SizedBox(width: 12),
          Flexible(child: value),
        ],
      ),
    );
  }
}
