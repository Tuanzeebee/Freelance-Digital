import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_repository.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

import 'support/api_fakes.dart';
import 'support/profile_fakes.dart';

const _me = Profile(
  username: 'an',
  skills: [
    ProfileSkill(skillId: 's-go', name: 'Go', level: 'intermediate', years: 3),
    ProfileSkill(skillId: 'p-zig', name: 'Zig', status: 'pending'),
  ],
);

Future<FakeProfileRepository> _open(
  WidgetTester tester, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = FakeProfileRepository(me: _me);
  final router = createAppRouter(initialLocation: RouteNames.profileSkills);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [profileRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> _search(WidgetTester tester, String text) async {
  await tester.enterText(find.byKey(const Key('account-skill-search')), text);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a skill shows its level and years', (tester) async {
    await _open(tester);
    expect(find.text('Trung bình, 3 năm'), findsOneWidget);
  });

  testWidgets('level and years can be changed within 0 to 50', (tester) async {
    final repo = await _open(tester);
    await _tap(tester, find.text('Go'));
    await _tap(tester, find.text('Chuyên gia'));
    await _tap(tester, find.byTooltip('Thêm một năm'));
    await _tap(tester, find.text('Xong'));
    expect(find.text('Chuyên gia, 4 năm'), findsOneWidget);
    await _tap(tester, find.text('Lưu kỹ năng'));
    final go = repo.savedSkills.first;
    expect((go.level, go.years), ('expert', 4));
  });

  testWidgets('years stop at zero', (tester) async {
    await _open(tester);
    await _tap(tester, find.text('Zig'));
    final minus = tester.widget<IconButton>(
      find.widgetWithIcon(IconButton, Icons.remove_rounded),
    );
    expect(minus.onPressed, isNull);
  });

  testWidgets('a skill can be removed from its sheet', (tester) async {
    await _open(tester);
    await _tap(tester, find.text('Go'));
    await _tap(tester, find.text('Xoá kỹ năng'));
    expect(find.text('Trung bình, 3 năm'), findsNothing);
  });

  testWidgets('a pending skill is labelled and kept on save', (tester) async {
    final repo = await _open(tester);
    expect(find.text('Chờ duyệt'), findsOneWidget);
    await _tap(tester, find.text('Lưu kỹ năng'));
    expect(repo.savedSkills.map((s) => s.skillId), contains('p-zig'));
  });

  testWidgets('a missing skill can be proposed', (tester) async {
    final repo = await _open(tester);
    await _search(tester, 'Rust nhúng');
    await _tap(tester, find.text('Đề xuất "Rust nhúng"'));
    await _tap(tester, find.text('Backend'));
    expect(repo.calls, contains('propose:Rust nhúng:backend'));
    expect(find.widgetWithText(ListTile, 'Rust nhúng'), findsOneWidget);
    expect(find.text('Chờ duyệt'), findsNWidgets(2));
  });

  testWidgets('an existing name offers no proposal', (tester) async {
    await _open(tester);
    await _search(tester, 'go');
    expect(find.textContaining('Đề xuất'), findsNothing);
  });

  test('the proposal goes to the skills endpoint', () async {
    final (api, adapter) = client(
      (_) => json(
        201,
        ok({
          'id': 'p1',
          'name': 'Zig',
          'category': 'backend',
          'status': 'pending',
        }),
      ),
      FakeTokens('t'),
    );
    final skill = await ApiProfileRepository(
      api,
    ).proposeSkill('Zig', 'backend');
    expect(skill.pending, isTrue);
    expect(adapter.requests.single.path, '/profiles/me/skills/proposals');
    expect(adapter.requests.single.data, {
      'name': 'Zig',
      'category': 'backend',
    });
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        await _open(tester, size: size, text: text);
        await _tap(tester, find.text('Go'));
        expect(tester.takeException(), isNull);
      });
    }
  }
}
