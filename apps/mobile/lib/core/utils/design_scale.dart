import 'package:flutter/widgets.dart';

const double designWidth = 393;
const double designHeight = 852;

extension DesignScale on BuildContext {
  double sx(double value) => value * MediaQuery.sizeOf(this).width / designWidth;

  double sy(double value) =>
      value * MediaQuery.sizeOf(this).height / designHeight;

  double ss(double value) => value * (sx(1) + sy(1)) / 2;
}
