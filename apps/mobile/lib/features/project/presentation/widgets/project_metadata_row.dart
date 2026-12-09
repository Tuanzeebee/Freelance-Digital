import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/config/app_prefs.dart';

/// 3-column metadata strip ("Ngân sách / Hạn chót / Cấp độ") shown right
/// under the project title.
class ProjectMetadataRow extends StatelessWidget {
  const ProjectMetadataRow({
    super.key,
    required this.budget,
    required this.deadline,
    required this.level,
  });

  final String budget;
  final String deadline;
  final String level;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        Expanded(
          child: _Cell(
            label: tr('Ngân sách', 'Budget'),
            value: budget,
            valueStyle: AppTypography.sized(
              16,
              base: AppTypography.headingMD,
            ).copyWith(color: AppColors.primary),
          ),
        ),
        _divider(),
        Expanded(
          child: _Cell(
            label: tr('Hạn chót', 'Deadline'),
            value: deadline,
            valueStyle: AppTypography.sized(14, base: AppTypography.headingSM),
          ),
        ),
        _divider(),
        Expanded(
          child: _Cell(
            label: tr('Cấp độ', 'Level'),
            value: level,
            valueStyle: AppTypography.sized(14, base: AppTypography.headingSM),
          ),
        ),
      ],
    );
  }

  Widget _divider() {
    return Container(
      width: 1,
      height: 36,
      color: AppColors.border,
      margin: const EdgeInsets.symmetric(horizontal: 4),
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell({
    required this.label,
    required this.value,
    required this.valueStyle,
  });

  final String label;
  final String value;
  final TextStyle valueStyle;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          label,
          style: AppTypography.bodySM.copyWith(color: AppColors.textHint),
        ),
        const SizedBox(height: 6),
        Text(value, style: valueStyle),
      ],
    );
  }
}
