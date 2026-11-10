import 'package:flutter/widgets.dart';

import 'design_scale.dart';

/// Width classes. Breakpoints follow Material 3 window size classes, plus a
/// `small` class for 320–359 dp phones (iPhone SE 1st gen, small Androids).
enum ScreenClass { small, phone, tablet }

/// Shared responsive values for one screen width.
///
/// Geometry (padding, icon box, card height) scales with [scale], clamped so a
/// tablet does not blow a phone layout up; tablets change layout instead
/// (wider content column, more columns). Font sizes are never scaled
/// (DESIGN.md): text follows the system `textScaler`.
@immutable
class Responsive {
  const Responsive(this.width);

  factory Responsive.of(BuildContext context) =>
      Responsive(MediaQuery.sizeOf(context).width);

  static const smallMax = 360.0;
  static const tabletMin = 600.0;
  static const minScale = 0.85;
  static const maxScale = 1.15;

  /// Widest content column on a tablet or a phone in landscape.
  static const tabletContentWidth = 840.0;

  final double width;

  ScreenClass get screenClass => width < smallMax
      ? ScreenClass.small
      : width < tabletMin
          ? ScreenClass.phone
          : ScreenClass.tablet;

  bool get isSmall => screenClass == ScreenClass.small;
  bool get isTablet => screenClass == ScreenClass.tablet;

  /// Geometry scale against a reference frame [frame] dp wide.
  double scaleFor(double frame) =>
      (width / frame).clamp(minScale, maxScale).toDouble();

  /// Geometry scale against the 393 dp design frame.
  double get scale => scaleFor(designWidth);

  /// [value] scaled by [scale].
  double s(double value) => value * scale;

  /// Picks a value per screen class; [small] falls back to [phone].
  T pick<T>({required T phone, T? small, required T tablet}) =>
      switch (screenClass) {
        ScreenClass.small => small ?? phone,
        ScreenClass.phone => phone,
        ScreenClass.tablet => tablet,
      };

  /// Horizontal screen padding.
  double get gutter => pick(small: 8, phone: 10, tablet: 24);

  /// Max width of the content column.
  double get contentMaxWidth =>
      pick(phone: double.infinity, tablet: tabletContentWidth);
}

extension ResponsiveContext on BuildContext {
  Responsive get responsive => Responsive.of(this);
}

/// Centres [child] in a column no wider than [Responsive.contentMaxWidth],
/// with the responsive gutter on both sides.
class ResponsiveCenter extends StatelessWidget {
  const ResponsiveCenter({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final r = context.responsive;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: r.gutter),
      child: Center(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: r.contentMaxWidth),
          child: child,
        ),
      ),
    );
  }
}

/// Lays [children] out in one row of equal widths. When an item would be
/// narrower than [minItemWidth] (small phone, large system text) the row
/// scrolls sideways instead of squeezing.
class AdaptiveRow extends StatelessWidget {
  const AdaptiveRow({
    super.key,
    required this.children,
    required this.minItemWidth,
    this.gap = 7,
  });

  final List<Widget> children;
  final double minItemWidth;
  final double gap;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) {
          final count = children.length;
          final fit = (constraints.maxWidth - (count - 1) * gap) / count;
          final width = fit < minItemWidth ? minItemWidth : fit;
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final (index, child) in children.indexed) ...[
                    if (index > 0) SizedBox(width: gap),
                    SizedBox(width: width, child: child),
                  ],
                ],
              ),
            ),
          );
        },
      );
}
