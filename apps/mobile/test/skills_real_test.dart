import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

import 'support/profile_fakes.dart';

Future<FakeProfileRepository> openSkills(WidgetTester tester) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final fake = FakeProfileRepository();
  final router = createAppRouter(initialLocation: RouteNames.profileSkills);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [profileRepositoryProvider.overrideWithValue(fake)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return fake;
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('skills_screen_marks_current_skills', (tester) async {
    await openSkills(tester);
    expect(find.text('Kỹ năng đã chọn (2)'), findsOneWidget);
    // Catalog skills not chosen yet are offered.
    expect(find.text('Go'), findsOneWidget);
  });

  testWidgets('save_puts_whole_set', (tester) async {
    final fake = await openSkills(tester);
    await tester.enterText(find.byKey(const Key('account-skill-search')), 'go');
    await tester.pumpAndSettle();
    await tap(tester, find.text('Go'));
    await tap(tester, find.text('Lưu kỹ năng'));
    expect(fake.calls, contains('skills:s-flutter,s-dart,s-go'));
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(find.text('Go'), findsOneWidget);
  });

  testWidgets('limit_error_is_shown', (tester) async {
    final fake = await openSkills(tester);
    fake.failures['skills'] = const ApiException(
      status: 400,
      code: 'SKILL_LIMIT_EXCEEDED',
      message: 'Tối đa 20 kỹ năng.',
    );
    await tap(tester, find.text('Go'));
    await tap(tester, find.text('Lưu kỹ năng'));
    expect(find.text('Tối đa 20 kỹ năng.'), findsOneWidget);
    expect(find.text('Thiết lập skill tags'), findsOneWidget);
  });
}
