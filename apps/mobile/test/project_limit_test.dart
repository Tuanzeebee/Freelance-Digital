import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/jobs_repository.dart';
import 'package:freelance_digital_mobile/features/jobs/providers/jobs_providers.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/seller_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/seller_providers.dart';
import 'package:freelance_digital_mobile/shared/widgets/project_limit.dart';

import 'support/api_fakes.dart';

Future<void> _open(
  WidgetTester tester,
  String path, {
  ProjectLimit? jobs,
  ProjectLimit? assets,
  bool store = false,
}) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path, storeBuild: store);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        if (jobs != null) jobLimitProvider.overrideWith((_) async => jobs),
        if (assets != null)
          assetLimitProvider.overrideWith((_) async => assets),
        if (store)
          appConfigProvider.overrideWithValue(
            const AppConfig(
              apiOrigin: '',
              privyAppId: '',
              privyClientId: '',
              reownProjectId: '',
              storeBuild: true,
            ),
          ),
      ],
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  test('both limits are read, and null means no limit', () async {
    final (api, adapter) = client(
      (r) => json(
        200,
        ok({'active': 3, 'limit': r.path.contains('jobs') ? 7 : null}),
      ),
      FakeTokens('t'),
    );
    final jobs = await ApiJobsRepository(api).jobLimit();
    final assets = await ApiSellerRepository(api).assetLimit();
    expect((jobs.active, jobs.limit, jobs.reached), (3, 7, false));
    expect((assets.active, assets.limit, assets.reached), (3, null, false));
    expect(adapter.requests.map((r) => r.path), [
      '/me/jobs/limit',
      '/me/assets/limit',
    ]);
  });

  testWidgets('jobs show their usage', (tester) async {
    await _open(
      tester,
      RouteNames.jobManage,
      jobs: const ProjectLimit(active: 3, limit: 7),
    );
    expect(find.text('3/7 job đang mở'), findsOneWidget);
    expect(find.text('Đóng một job để đăng thêm.'), findsNothing);
  });

  testWidgets('assets without a limit say so', (tester) async {
    await _open(
      tester,
      RouteNames.myAssets,
      assets: const ProjectLimit(active: 3),
    );
    expect(find.text('3 tài sản đang bán, không giới hạn'), findsOneWidget);
  });

  testWidgets('the Play build explains a full limit without an upgrade', (
    tester,
  ) async {
    await _open(
      tester,
      RouteNames.myAssets,
      assets: const ProjectLimit(active: 7, limit: 7),
      store: true,
    );
    expect(find.text('7/7 tài sản đang bán'), findsOneWidget);
    expect(
      find.text('Tạm ngừng bán một tài sản để đăng thêm.'),
      findsOneWidget,
    );
    expect(find.textContaining('Nâng'), findsNothing);
    expect(find.textContaining('nâng'), findsNothing);
  });
}
