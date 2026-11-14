import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

import 'support/profile_fakes.dart';

const an = Profile(
  username: 'an-dev',
  displayName: 'An Trần',
  headline: 'Go backend',
  ratingAvg: 4.5,
  ratingCount: 2,
  skills: [ProfileSkill(skillId: 's-go', name: 'Go')],
);

Future<FakeProfileRepository> open(
  WidgetTester tester,
  String path, {
  FakeProfileRepository? repo,
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        if (repo != null) profileRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return repo ?? FakeProfileRepository();
}

void main() {
  testWidgets('public_profile_loads_by_username', (tester) async {
    final fake = FakeProfileRepository()..publics['an-dev'] = an;
    await open(tester, RouteNames.publicProfileOf('an-dev'), repo: fake);
    expect(fake.calls, contains('public:an-dev'));
    expect(find.text('An Trần'), findsOneWidget);
    expect(find.text('Go backend'), findsOneWidget);
    expect(find.text('Đánh giá (2)'), findsOneWidget);
    expect(find.text('Template Đang Bán'), findsOneWidget);
  });

  testWidgets('unknown_username_shows_not_found', (tester) async {
    await open(
      tester,
      RouteNames.publicProfileOf('nobody'),
      repo: FakeProfileRepository(),
    );
    expect(find.text('Không tìm thấy hồ sơ.'), findsOneWidget);
  });

  testWidgets('public_portfolio_lists_nfts', (tester) async {
    final fake = FakeProfileRepository()..publics['an-dev'] = an;
    await open(tester, RouteNames.publicPortfolioOf('an-dev'), repo: fake);
    expect(find.text('Portfolio on-chain'), findsOneWidget);
    expect(find.text('NFT Một'), findsOneWidget);
    expect(fake.calls, contains('portfolio:an-dev:'));
  });

  testWidgets('demo_linhdao_still_opens', (tester) async {
    await open(tester, RouteNames.demoPublicProfile);
    expect(find.text('Linh Đào'), findsOneWidget);
  });
}
