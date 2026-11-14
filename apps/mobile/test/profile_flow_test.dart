import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> _pump(WidgetTester tester, {String path = RouteNames.home}) async {
  tester.view.physicalSize = const Size(320, 568);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        routerConfig: router,
        theme: AppTheme.light(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: const TextScaler.linear(1.5),
            padding: const EdgeInsets.only(top: 24, bottom: 24),
          ),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tapText(WidgetTester tester, String text) async {
  final target = find.text(text);
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Account opens own profile and shows saved edits', (
    tester,
  ) async {
    await _pump(tester);
    await _tapText(tester, 'Tài khoản');
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(find.byType(ProvaWordmark), findsOneWidget);
    await _tapText(tester, 'Chỉnh sửa');
    expect(find.text('Chỉnh sửa hồ sơ'), findsOneWidget);

    final bio = find.byKey(const Key('profile-bio'));
    await tester.ensureVisible(bio);
    tester.view.viewInsets = const FakeViewPadding(bottom: 220);
    await tester.enterText(bio, 'Mình xây dựng ứng dụng Flutter.');
    await tester.pumpAndSettle();
    expect(find.text('Lưu cập nhật').hitTestable(), findsOneWidget);
    FocusManager.instance.primaryFocus?.unfocus();
    tester.view.resetViewInsets();
    await tester.pumpAndSettle();
    final skill = find.ancestor(
      of: find.text('Thêm kỹ năng (ví dụ: Python)'),
      matching: find.byType(TextField),
    );
    await tester.ensureVisible(skill);
    await tester.enterText(skill, 'Figma');
    await tester.ensureVisible(find.byTooltip('Thêm kỹ năng'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Thêm kỹ năng'));
    await tester.pumpAndSettle();
    expect(find.text('Figma'), findsOneWidget);
    await _tapText(tester, 'Lưu cập nhật');
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(find.text('Mình xây dựng ứng dụng Flutter.'), findsOneWidget);
    await _tapText(tester, '+4');
    expect(find.text('Figma'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Public profile messages and opens the matching portfolio', (
    tester,
  ) async {
    await _pump(tester, path: '/profiles/linhdao');
    expect(find.text('Hồ sơ người dùng'), findsOneWidget);
    expect(find.text('Linh Đào'), findsOneWidget);
    expect(find.byTooltip('Quay lại'), findsNothing);
    await _tapText(tester, 'Nhắn tin');
    expect(find.text('Linh Đào'), findsOneWidget);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    await _tapText(tester, 'Xem portfolio đầy đủ');
    expect(find.text('Portfolio on-chain'), findsOneWidget);
    expect(find.text('Landing Page Template'), findsOneWidget);
    await _tapText(tester, 'On-chain');
    expect(find.text('Bằng chứng on-chain'), findsOneWidget);
    expect(find.text('Avalanche Fuji'), findsOneWidget);
  });

  testWidgets('Account tab lists settings and pushed pages return to it', (
    tester,
  ) async {
    await _pump(tester, path: RouteNames.profile);
    expect(find.byTooltip('Quay lại'), findsNothing);
    await _tapText(tester, 'Hồ sơ công khai mẫu (Linh Đào)');
    expect(find.text('Hồ sơ người dùng'), findsOneWidget);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    await _tapText(tester, 'Portfolio on-chain');
    expect(find.text('Portfolio on-chain'), findsOneWidget);
    expect(find.text('Cài đặt tài khoản'), findsNothing);
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Cài đặt tài khoản'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
