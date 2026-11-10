import 'package:flutter/widgets.dart';

const double designWidth = 393;
const double designHeight = 852;

extension DesignScale on BuildContext {
  double sx(double value) =>
      value * MediaQuery.sizeOf(this).width / designWidth;

  double sy(double value) =>
      value * MediaQuery.sizeOf(this).height / designHeight;

  double ss(double value) {
    final Size size = MediaQuery.sizeOf(this);
    final double scaleX = size.width / designWidth;
    final double scaleY = size.height / designHeight;
    return value * (scaleX < scaleY ? scaleX : scaleY);
  }
}
