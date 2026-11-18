import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/widgets/jobs_ui.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_level.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

import 'support/profile_fakes.dart';

const _skill = ProfileSkill(skillId: 's1', name: 'Go');
const _empty = Profile(username: 'an');
const _submit = Key('job-primary-action');

Future<FakeProfileRepository> _open(
  WidgetTester tester,
  String path,
  Profile me, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = FakeProfileRepository(me: me);
  final router = createAppRouter(initialLocation: path);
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

bool _submitEnabled(WidgetTester tester) =>
    tester.widget<JobAction>(find.byKey(_submit)).onPressed != null;

void main() {
  group('profileLevel', () {
    test('empty profile is L1 and misses everything', () {
      final r = profileLevel(_empty);
      expect(r.level, 1);
      expect(r.l2Done, isFalse);
      expect(r.l2Missing, L2Item.values);
      expect(r.suggestions, ProfileSuggestion.values);
    });

    test('headline, bio and one skill make L2', () {
      final r = profileLevel(
        _empty.copyWith(headline: 'Go dev', bio: 'API', skills: [_skill]),
      );
      expect(r.level, 2);
      expect(r.l2Done, isTrue);
      expect(r.l2Missing, isEmpty);
    });

    test('approved KYC is L3 without L2', () {
      final r = profileLevel(
        _empty.copyWith(
          kycStatus: 'approved',
          headline: 'Go dev',
          skills: [_skill],
        ),
      );
      expect(r.level, 3);
      expect(r.kyc, isTrue);
      expect(r.l2Done, isFalse);
      expect(r.l2Missing, [L2Item.bio]);
    });

    test('pending KYC is not L3', () {
      expect(profileLevel(_empty.copyWith(kycStatus: 'pending')).level, 1);
    });

    test('a blank headline is missing', () {
      final r = profileLevel(
        _empty.copyWith(headline: '   ', bio: 'b', skills: [_skill]),
      );
      expect(r.l2Missing, [L2Item.headline]);
    });

    test('any social link removes that suggestion', () {
      final r = profileLevel(
        _empty.copyWith(github: 'x', avatarUrl: 'https://a/b.png'),
      );
      expect(r.suggestions, [ProfileSuggestion.portfolio]);
    });

    test('applyMissing needs a headline and a skill', () {
      expect(applyMissing(_empty.copyWith(bio: 'b')), ApplyItem.values);
      expect(
        applyMissing(_empty.copyWith(headline: 'Go', skills: [_skill])),
        isEmpty,
      );
      expect(
        applyMissing(
          _empty.copyWith(
            headline: ' ',
            skills: const [ProfileSkill(skillId: '', name: '')],
          ),
        ),
        ApplyItem.values,
      );
    });
  });

  testWidgets('the card shows the level and what is missing', (tester) async {
    await _open(tester, RouteNames.profile, _empty);
    expect(find.text('Level 1: Cơ bản'), findsOneWidget);
    expect(find.text('Thêm tiêu đề'), findsOneWidget);
    expect(find.text('Thêm kỹ năng'), findsOneWidget);
  });

  testWidgets('a complete profile collapses to one line', (tester) async {
    await _open(
      tester,
      RouteNames.profile,
      _empty.copyWith(
        headline: 'Go',
        bio: 'API',
        kycStatus: 'approved',
        skills: [_skill],
      ),
    );
    expect(
      find.text('Level 3: KYC Verified. Hồ sơ đã đầy đủ.'),
      findsOneWidget,
    );
    expect(find.text('Thêm tiêu đề'), findsNothing);
  });

  testWidgets('applying waits for the profile and keeps the letter', (
    tester,
  ) async {
    final repo = await _open(
      tester,
      RouteNames.jobDetailPath('defi-ui'),
      _empty,
    );
    expect(_submitEnabled(tester), isFalse);
    final letter = find.byWidgetPredicate(
      (w) => w is TextFormField && w.controller?.text == '',
    );
    await tester.ensureVisible(letter.last);
    await tester.enterText(letter.last, 'Thư ứng tuyển của tôi');
    await tester.pumpAndSettle();

    await _tap(tester, find.text('Bổ sung hồ sơ'));
    await tester.enterText(find.byKey(const Key('apply-headline')), 'Go dev');
    await tester.pumpAndSettle();
    await _tap(tester, find.byType(FilterChip).first);
    await _tap(tester, find.text('Lưu hồ sơ'));

    expect(repo.calls.any((c) => c.startsWith('skills:')), isTrue);
    expect(find.text('Lưu hồ sơ'), findsNothing);
    expect(find.text('Thư ứng tuyển của tôi'), findsOneWidget);
    expect(_submitEnabled(tester), isTrue);
  });

  testWidgets('a ready profile applies without the sheet', (tester) async {
    await _open(
      tester,
      RouteNames.jobDetailPath('defi-ui'),
      _empty.copyWith(headline: 'Go', skills: [_skill]),
    );
    expect(find.text('Bổ sung hồ sơ'), findsNothing);
    expect(_submitEnabled(tester), isTrue);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        await _open(tester, RouteNames.profile, _empty, size: size, text: text);
        expect(tester.takeException(), isNull);
        await _open(
          tester,
          RouteNames.jobDetailPath('defi-ui'),
          _empty,
          size: size,
          text: text,
        );
        await _tap(tester, find.text('Bổ sung hồ sơ'));
        expect(tester.takeException(), isNull);
      });
    }
  }
}
