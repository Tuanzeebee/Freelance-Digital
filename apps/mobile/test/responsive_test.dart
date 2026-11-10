import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/utils/responsive.dart';

void main() {
  test('screen class follows the breakpoints', () {
    expect(const Responsive(320).screenClass, ScreenClass.small);
    expect(const Responsive(359.9).screenClass, ScreenClass.small);
    expect(const Responsive(360).screenClass, ScreenClass.phone);
    expect(const Responsive(599).screenClass, ScreenClass.phone);
    expect(const Responsive(600).screenClass, ScreenClass.tablet);
  });

  test('geometry scale is relative to the frame and clamped', () {
    expect(const Responsive(393).scale, 1);
    expect(const Responsive(200).scale, Responsive.minScale);
    expect(const Responsive(1200).scale, Responsive.maxScale);
    expect(const Responsive(354).scaleFor(354), 1);
    expect(const Responsive(393).s(10), 10);
  });

  test('pick falls back from small to phone', () {
    expect(const Responsive(320).pick(phone: 1, tablet: 3), 1);
    expect(const Responsive(320).pick(small: 0, phone: 1, tablet: 3), 0);
    expect(const Responsive(800).pick(phone: 1, tablet: 3), 3);
    expect(const Responsive(800).contentMaxWidth, 840);
    expect(const Responsive(393).contentMaxWidth, double.infinity);
  });
}
