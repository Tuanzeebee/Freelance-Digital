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
    TextStyle? style,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = style,
       _role = _bodyMD;

  const AppText.display(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _displayLarge;
  const AppText.headingXL(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _headingXL;
  const AppText.headingLG(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _headingLG;
  const AppText.headingMD(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _headingMD;
  const AppText.headingSM(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _headingSM;
  const AppText.bodyLG(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _bodyLG;
  const AppText.body(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _bodyMD;
  const AppText.bodySM(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _bodySM;
  const AppText.label(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _labelMD;
  const AppText.labelSM(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _labelSM;
  const AppText.price(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _price;
  const AppText.mono(
    this.data, {
    super.key,
    this.color,
    this.weight,
    this.align,
    this.maxLines,
  }) : _style = null,
       _role = _mono;

  final String data;

  // Ramp styles are getters (their colour follows the theme), so the const
  // constructors keep a tear-off and read the style when building.
  final TextStyle? _style;
  final TextStyle Function() _role;
  static TextStyle _bodyLG() => AppTypography.bodyLG;
  static TextStyle _bodyMD() => AppTypography.bodyMD;
  static TextStyle _bodySM() => AppTypography.bodySM;
  static TextStyle _displayLarge() => AppTypography.displayLarge;
  static TextStyle _headingLG() => AppTypography.headingLG;
  static TextStyle _headingMD() => AppTypography.headingMD;
  static TextStyle _headingSM() => AppTypography.headingSM;
  static TextStyle _headingXL() => AppTypography.headingXL;
  static TextStyle _labelMD() => AppTypography.labelMD;
  static TextStyle _labelSM() => AppTypography.labelSM;
  static TextStyle _mono() => AppTypography.mono;
  static TextStyle _price() => AppTypography.price;

  TextStyle get style => _style ?? _role();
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
