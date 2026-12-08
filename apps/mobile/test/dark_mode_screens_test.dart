import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/app.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'support/prefs_fakes.dart';

double _contrast(Color a, Color b) {
  final la = a.computeLuminance(), lb = b.computeLuminance();
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

/// The nearest opaque colour painted behind [element], from the widgets
/// that paint one (Material, Container, DecoratedBox, ColoredBox, Scaffold).
Color? _groundOf(Element element, ThemeData theme) {
  Color? found;
  Color? solid(Color? c) => c != null && c.a >= 0.6 ? c : null;
  Color? fromDecoration(Decoration? d) {
    if (d is BoxDecoration) {
      return solid(d.color) ??
          (d.gradient == null ? null : solid(d.gradient!.colors.first));
    }
    if (d is ShapeDecoration) {
      return solid(d.color) ??
          (d.gradient == null ? null : solid(d.gradient!.colors.first));
    }
    return null;
  }

  element.visitAncestorElements((ancestor) {
    final w = ancestor.widget;
    found = switch (w) {
      ColoredBox(:final color) => solid(color),
      DecoratedBox(:final decoration) => fromDecoration(decoration),
      Container(:final color, :final decoration) =>
        solid(color) ?? fromDecoration(decoration),
      Ink(:final decoration) => fromDecoration(decoration),
      Card(:final color) =>
        solid(color ?? theme.cardTheme.color) ??
            theme.colorScheme.surfaceContainerLow,
      Material(:final type, :final color)
          when type != MaterialType.transparency =>
        solid(color ?? theme.canvasColor),
      Scaffold(:final backgroundColor) => solid(
        backgroundColor ?? theme.scaffoldBackgroundColor,
      ),
      _ => null,
    };
    return found == null;
  });
  return found;
}

bool _hidden(Element element) {
  var hidden = false;
  element.visitAncestorElements((a) {
    final w = a.widget;
    hidden =
        (w is Offstage && w.offstage) ||
        (w is Visibility && !w.visible) ||
        (w is Opacity && w.opacity < 0.05) ||
        (w is TickerMode && !w.enabled) ||
        // Icons are glyphs, not text; their colours are art-directed.
        w is Icon;
    return !hidden;
  });
  return hidden;
}

/// Texts that read below [minimum] contrast on their ground, as
/// "route: 'text' fg on bg (ratio)".
List<String> lowContrastTexts(
  WidgetTester tester,
  String route, {
  double minimum = 3,
}) {
  final problems = <String>[];
  final screen = Offset.zero & tester.view.physicalSize;
  for (final element in find.byType(RichText).evaluate()) {
    if (_hidden(element)) continue;
    final box = element.renderObject;
    if (box is! RenderBox || !box.hasSize || box.size.isEmpty) continue;
    final rect = box.localToGlobal(Offset.zero) & box.size;
    if (!screen.overlaps(rect)) continue;
    final theme = Theme.of(element);
    final ground = _groundOf(element, theme);
    if (ground == null) continue;
    final span = (element.widget as RichText).text;
    span.visitChildren((child) {
      final text = child is TextSpan ? (child.text ?? '') : '';
      final color = child.style?.color ?? span.style?.color;
      if (text.trim().isEmpty || color == null || color.a < 0.6) return true;
      final ratio = _contrast(color, ground);
      if (ratio < minimum) {
        problems.add(
          '$route: "${text.length > 30 ? text.substring(0, 30) : text}" '
          '${color.toARGB32().toRadixString(16)} on '
          '${ground.toARGB32().toRadixString(16)} '
          '(${ratio.toStringAsFixed(2)})',
        );
      }
      return true;
    });
  }
  // A page that stays light in dark mode.
  for (final element in find.byType(Scaffold).evaluate()) {
    if (_hidden(element)) continue;
    final theme = Theme.of(element);
    final scaffold = element.widget as Scaffold;
    final ground = scaffold.backgroundColor ?? theme.scaffoldBackgroundColor;
    if (ground.a > 0.6 && ground.computeLuminance() > 0.4) {
      problems.add(
        '$route: light page ${ground.toARGB32().toRadixString(16)}',
      );
    }
  }
  return problems;
}

const darkRoutes = [
  RouteNames.home,
  RouteNames.jobs,
  RouteNames.jobList,
  RouteNames.jobApplications,
  RouteNames.jobRecommendations,
  RouteNames.marketplace,
  RouteNames.inbox,
  RouteNames.notifications,
  RouteNames.profile,
  RouteNames.more,
  RouteNames.settings,
  RouteNames.wallet,
  RouteNames.login,
  RouteNames.onboardingRole,
];

void main() {
  setUp(() async {
    useMemoryPrefs();
    await AppPrefs.setTheme(AppThemeChoice.dark);
  });
  tearDown(() => AppPrefs.debugReset());

  for (final route in darkRoutes) {
    testWidgets('dark mode keeps text readable on $route', (tester) async {
      tester.view.physicalSize = const Size(393, 852);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = createAppRouter(initialLocation: route);
      addTearDown(router.dispose);
      await tester.pumpWidget(ProviderScope(child: ProvaApp(router: router)));
      await tester.pumpAndSettle();
      expect(lowContrastTexts(tester, route), isEmpty);
    });
  }
}
