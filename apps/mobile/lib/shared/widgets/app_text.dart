import 'package:flutter/material.dart';

import '../../core/config/theme/app_typography.dart';

/// Text in one of the app's ramp styles, so screens never hand-roll a
/// `TextStyle`. Pick the role by constructor; tweak only colour and weight.
///
/// ```dart
/// AppText.headingLG('Hồ sơ cá nhân')
/// AppText.body('Mô tả ngắn', maxLines: 2)
/// AppText.price('1.490.000đ')
/// ```
class AppText extends StatelessWidget {
  const AppText(
    this.data, {
    super.key,
    this.style = AppTypography.bodyMD,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  });

  const AppText.display(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.displayLarge;
  const AppText.headingXL(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.headingXL;
  const AppText.headingLG(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.headingLG;
  const AppText.headingMD(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.headingMD;
  const AppText.headingSM(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.headingSM;
  const AppText.bodyLG(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.bodyLG;
  const AppText.body(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.bodyMD;
  const AppText.bodySM(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.bodySM;
  const AppText.label(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.labelMD;
  const AppText.labelSM(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.labelSM;
  const AppText.price(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.price;
  const AppText.mono(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : style = AppTypography.mono;

  final String data;
  final TextStyle style;
  final Color? color;
  final FontWeight? weight;
  final TextAlign? align;

  /// Lines before the text ends in an ellipsis; null wraps freely.
  final int? maxLines;

  @override
  Widget build(BuildContext context) => Text(
    data,
    style: style.copyWith(color: color, fontWeight: weight),
    textAlign: align,
    maxLines: maxLines,
    overflow: maxLines == null ? null : TextOverflow.ellipsis,
  );
}
