import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/billing/data/billing_repository.dart';
import 'package:freelance_digital_mobile/features/billing/providers/billing_providers.dart';
import 'package:freelance_digital_mobile/features/inbox/data/notification_text.dart';
import 'package:freelance_digital_mobile/features/jobs/providers/jobs_providers.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/market_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/seller_providers.dart';
import 'package:freelance_digital_mobile/shared/widgets/project_limit.dart';
import 'package:freelance_digital_mobile/shared/widgets/store_purchase_notice.dart';

import 'support/api_fakes.dart';

class _Billing extends PreviewBillingRepository {
  final pages = <int>[];

  @override
  Future<BillingMe> me() async => BillingMe(
    plan: 'plus',
    status: 'grace',
    periodEnd: DateTime(2026, 12, 18),
    graceEnd: DateTime(2026, 12, 21),
    wallet: CreditWallet(
      balance: 120,
      held: 5,
      periodUsed: 30,
      periodEnd: DateTime(2026, 12, 18),
    ),
  );

  @override
  Future<MarketPage<CreditTx>> creditTransactions(int page) async {
    pages.add(page);
    return page == 1
        ? MarketPage([
            for (var i = 0; i < 20; i++)
              CreditTx(id: 't$i', kind: 'release', amount: 5),
          ], nextCursor: '2')
        : const MarketPage([CreditTx(id: 'end', kind: 'expire', amount: -9)]);
  }
}

Future<_Billing> _open(
  WidgetTester tester, {
  bool store = false,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = _Billing();
  final router = createAppRouter(
    initialLocation: RouteNames.billing,
    storeBuild: store,
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        billingRepositoryProvider.overrideWithValue(repo),
        assetLimitProvider.overrideWith(
          (_) async => const ProjectLimit(active: 3, limit: 7),
        ),
        jobLimitProvider.overrideWith(
          (_) async => const ProjectLimit(active: 2, limit: 7),
        ),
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
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

Iterable<String> _texts(WidgetTester tester) => tester
    .widgetList<Text>(find.byType(Text))
    .map((t) => t.data ?? t.textSpan?.toPlainText() ?? '');

void main() {
  test('the API shapes are read, without any price of a plan', () async {
    final (api, adapter) = client(
      (r) => json(
        200,
        ok(switch (r.path) {
          '/billing/me' => {
            'plan': 'pro',
            'subscription': {
              'status': 'active',
              'current_period_end': '2026-12-18T00:00:00Z',
            },
            'wallet': {'balance': 7, 'held': 1, 'period_used': 2},
          },
          '/billing/plans' => {
            'plans': [
              {'code': 'pro', 'price_vnd': 1},
            ],
            'ai_actions': [
              {
                'code': 'job_brief_optimize',
                'short_cost': 5,
                'long_cost': 10,
                'long_threshold_chars': 2000,
                'max_input_chars': 5000,
              },
            ],
          },
          _ => {
            'items': [
              {'id': 9, 'kind': 'hold', 'amount': -5},
            ],
            'page': 1,
            'size': 20,
            'total': 21,
          },
        }),
      ),
      FakeTokens('t'),
    );
    final repo = ApiBillingRepository(api);
    final me = await repo.me();
    expect((me.plan, me.status, me.wallet.balance), ('pro', 'active', 7));
    expect(me.periodEnd, isNotNull);
    final price = (await repo.aiPrices()).single;
    expect((price.costFor(2000), price.costFor(2001)), (5, 10));
    final page = await repo.creditTransactions(1);
    expect((page.items.single.id, page.nextCursor), ('9', '2'));
    expect(adapter.requests.last.queryParameters['page'], 1);
  });

  test('the last page has no next one', () async {
    final (api, _) = client(
      (_) => json(
        200,
        ok({
          'items': [
            {'id': 1, 'kind': 'grant', 'amount': 5},
          ],
          'total': 21,
        }),
      ),
      FakeTokens('t'),
    );
    final page = await ApiBillingRepository(api).creditTransactions(2);
    expect(page.nextCursor, isNull);
  });

  testWidgets('shows plan, period, status, limits, balance and usage', (
    tester,
  ) async {
    await _open(tester);
    expect(find.text('Gói hiện tại: Plus'), findsOneWidget);
    expect(find.text('Kỳ đến 18/12/2026'), findsOneWidget);
    expect(find.text('Đã hết kỳ'), findsOneWidget);
    expect(find.text('Vẫn dùng được đến 21/12/2026'), findsOneWidget);
    expect(find.text('Dự án: 3/7 tài sản, 2/7 job'), findsOneWidget);
    expect(find.text('120'), findsOneWidget);
    expect(find.text('Credit còn lại'), findsOneWidget);
    expect(find.text('Đã dùng 30'), findsOneWidget);
    expect(find.text('Đang xử lý 5'), findsOneWidget);
    expect(find.text('Còn lại 120'), findsOneWidget);
    final left = find.byWidgetPredicate(
      (w) => w is ColoredBox && w.color == AppColors.primary,
    );
    expect(tester.getSize(left).height, 10, reason: 'the bar is visible');
  });

  testWidgets('credit history loads page by page', (tester) async {
    final repo = await _open(tester);
    await tester.scrollUntilVisible(
      find.text('Credit cũ hết hạn'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    expect(repo.pages, [1, 2]);
    expect(find.text('-9'), findsOneWidget);
  });

  testWidgets('the Play build only says where buying happens', (tester) async {
    await _open(tester, store: true);
    expect(find.text(storePurchaseNotice), findsOneWidget);
    final all = _texts(tester).join('\n').toLowerCase();
    for (final banned in [
      'nâng cấp',
      'gia hạn',
      'mua gói',
      'checkout',
      'khuyến mãi',
      'hoá đơn',
      'vietqr',
      'http',
      '₫',
    ]) {
      expect(all, isNot(contains(banned)), reason: banned);
    }
    expect(find.byType(FilledButton), findsNothing);
  });

  test('billing notifications open the plan screen', () {
    for (final kind in [
      'billing.renewal_due',
      'billing.subscription.activated',
      'billing.subscription.expired',
      'billing.payment_mismatch',
    ]) {
      expect(notificationRoute(kind, const {}), RouteNames.billing);
    }
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        await _open(tester, size: size, text: text);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
