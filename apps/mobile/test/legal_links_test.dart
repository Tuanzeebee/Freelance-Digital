import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/shared/media/open_url.dart';

Future<List<LegalPage>> _open(
  WidgetTester tester,
  String path, {
  bool opens = true,
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final opened = <LegalPage>[];
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        openUrlProvider.overrideWithValue((page) async {
          opened.add(page);
          return opens;
        }),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return opened;
}

Future<void> _tap(WidgetTester tester, String label) async {
  final target = find.text(label).last;
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

/// Settings is a lazy list: rows further down do not exist until scrolled to.
Future<void> _tapRow(WidgetTester tester, String label) async {
  await tester.scrollUntilVisible(
    find.text(label),
    200,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text(label));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('settings lists legal pages and account deletion', (
    tester,
  ) async {
    final opened = await _open(tester, RouteNames.settings);
    await _tapRow(tester, 'Điều khoản');
    await _tapRow(tester, 'Chính sách bảo mật');
    expect(opened, [LegalPage.terms, LegalPage.privacy]);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 2000));
    await tester.pumpAndSettle();
    await _tapRow(tester, 'Xoá tài khoản');
    expect(find.text('Dữ liệu sẽ bị xoá'), findsOneWidget);
  });

  testWidgets('the words on the login screen open the pages', (tester) async {
    final opened = await _open(tester, RouteNames.login);
    await _tap(tester, 'Điều khoản');
    await _tap(tester, 'Chính sách bảo mật');
    expect(opened, [LegalPage.terms, LegalPage.privacy]);
  });

  testWidgets('a page that cannot open says so', (tester) async {
    await _open(tester, RouteNames.settings, opens: false);
    await _tapRow(tester, 'Điều khoản');
    expect(find.textContaining('Không mở được trang'), findsOneWidget);
  });
}
