import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/billing/data/billing_repository.dart';
import 'package:freelance_digital_mobile/features/billing/presentation/ai_confirm_sheet.dart';
import 'package:freelance_digital_mobile/features/billing/providers/billing_providers.dart';

import 'support/api_fakes.dart';

const _action = 'job_brief_optimize';
const _tick = AiRun.pollEvery;

ApiException _refused(int status, String code, int cost, int balance) =>
    ApiException.fromResponse(status, {
      'error': {
        'code': code,
        'details': {'cost': cost, 'balance': balance},
      },
    });

class _Billing extends PreviewBillingRepository {
  int balance = 120;
  final sent = <(int, String)>[];
  final failures = <Object>[];
  int polls = 0;
  AiGeneration Function() poll = () => const AiGeneration(
    id: 'g1',
    status: 'succeeded',
    cost: 5,
    output: 'Bản mới',
  );

  @override
  Future<AiQuote> quote(String action, int chars) async =>
      AiQuote(cost: 5, balance: balance);

  @override
  Future<AiGeneration> generate(
    String action,
    String input,
    int expectedCost,
    String idempotencyKey,
  ) async {
    sent.add((expectedCost, idempotencyKey));
    if (failures.isNotEmpty) throw failures.removeAt(0);
    return AiGeneration(id: 'g1', status: 'pending', cost: expectedCost);
  }

  @override
  Future<AiGeneration> generation(String id) async {
    polls++;
    return poll();
  }
}

class _Host extends StatefulWidget {
  const _Host();
  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  final field = TextEditingController(text: 'Bản cũ');
  bool busy = false;

  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Column(
      children: [
        TextField(key: const Key('brief'), controller: field, enabled: !busy),
        AiOptimizeButton(
          action: _action,
          controller: field,
          onBusy: (b) => setState(() => busy = b),
          onApplied: () => setState(() {}),
        ),
      ],
    ),
  );
}

Future<_Billing> _open(
  WidgetTester tester, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = _Billing();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [billingRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp(theme: AppTheme.light(), home: const _Host()),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

Future<void> _tap(WidgetTester tester, String label) async {
  await tester.tap(find.text(label));
  await tester.pumpAndSettle();
}

Future<void> _start(WidgetTester tester) =>
    _tap(tester, 'Tối ưu bằng AI, 5 Credit');

String _brief(WidgetTester tester) =>
    tester.widget<TextField>(find.byKey(const Key('brief'))).controller!.text;

bool _locked(WidgetTester tester) =>
    !tester.widget<TextField>(find.byKey(const Key('brief'))).enabled!;

void main() {
  test('idempotency keys are random v4 UUIDs', () {
    final a = newIdempotencyKey();
    expect(a, isNot(newIdempotencyKey()));
    expect(
      RegExp(
        r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
      ).hasMatch(a),
      isTrue,
    );
  });

  test('the run goes to the API with its key', () async {
    final (api, adapter) = client(
      (r) => json(
        r.method == 'POST' ? 202 : 200,
        ok(switch (r.path) {
          '/billing/ai/quote' => {'cost': 5, 'balance': 9},
          '/billing/ai/generations' => {
            'generation_id': 'g1',
            'status': 'pending',
            'cost': 5,
          },
          _ => {'id': 'g1', 'status': 'succeeded', 'cost': 5, 'output': 'Mới'},
        }),
      ),
      FakeTokens('t'),
    );
    final repo = ApiBillingRepository(api);
    final quote = await repo.quote(_action, 12);
    expect((quote.cost, quote.balance), (5, 9));
    expect(adapter.requests.last.queryParameters, {
      'action': _action,
      'chars': 12,
    });
    expect((await repo.generate(_action, 'Cũ', 5, 'k1')).id, 'g1');
    final post = adapter.requests.last;
    expect(post.headers['Idempotency-Key'], 'k1');
    expect(post.data, {
      'action': _action,
      'input': 'Cũ',
      'lang': 'vi',
      'expected_cost': 5,
    });
    expect((await repo.generation('g1')).output, 'Mới');
    expect(adapter.requests.last.path, '/billing/ai/generations/g1');
  });

  testWidgets('the sheet states cost, balances and OpenAI', (tester) async {
    await _open(tester);
    await _start(tester);
    expect(find.text('5 Credit'), findsOneWidget);
    expect(find.text('120 Credit'), findsOneWidget);
    expect(find.text('115 Credit'), findsOneWidget);
    expect(find.textContaining('gửi tới OpenAI'), findsOneWidget);
  });

  testWidgets('cancelling generates nothing', (tester) async {
    final repo = await _open(tester);
    await _start(tester);
    await _tap(tester, 'Huỷ');
    expect(repo.sent, isEmpty);
    expect(_brief(tester), 'Bản cũ');
  });

  testWidgets('a retry sends the same key', (tester) async {
    final repo = await _open(tester);
    repo.failures.add(ApiException.network);
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    expect(find.text(ApiException.network.message), findsOneWidget);
    await _tap(tester, 'Dùng 5 Credit');
    await tester.pump();
    expect(repo.sent, hasLength(2));
    expect(repo.sent.first.$2, repo.sent.last.$2);
    await tester.pump(_tick);
    await tester.pumpAndSettle();
  });

  testWidgets('closing after a lost answer still keeps the key', (
    tester,
  ) async {
    final repo = await _open(tester);
    repo.failures.add(ApiException.network);
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    await _tap(tester, 'Huỷ');
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    expect(repo.sent.first.$2, repo.sent.last.$2);
    await tester.pump(_tick);
    await tester.pumpAndSettle();
  });

  testWidgets('a changed cost asks again with a new key', (tester) async {
    final repo = await _open(tester);
    repo.failures.add(_refused(409, 'COST_CHANGED', 8, 120));
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    expect(find.textContaining('đã thay đổi'), findsOneWidget);
    expect(find.text('112 Credit'), findsOneWidget);
    expect(repo.sent, hasLength(1));
    await _tap(tester, 'Dùng 8 Credit');
    expect(repo.sent.last.$1, 8);
    expect(repo.sent.last.$2, isNot(repo.sent.first.$2));
    await tester.pump(_tick);
    await tester.pumpAndSettle();
  });

  testWidgets('no Credits left names the date and sells nothing', (
    tester,
  ) async {
    final repo = await _open(tester);
    repo.failures.add(_refused(402, 'INSUFFICIENT_CREDITS', 5, 2));
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    expect(find.text('Không đủ AI Credit'), findsOneWidget);
    expect(
      find.text(
        'Lần này cần 5 Credit, bạn còn 2. Credit được cấp lại ngày 18/12/2026.',
      ),
      findsOneWidget,
    );
    expect(find.textContaining('Nâng'), findsNothing);
    expect(find.textContaining('nâng'), findsNothing);
    expect(find.textContaining('Mua'), findsNothing);
    expect(find.textContaining('mua'), findsNothing);
  });

  testWidgets('a balance below the cost stops before generating', (
    tester,
  ) async {
    final repo = await _open(tester);
    repo.balance = 1;
    await _start(tester);
    expect(find.text('Không đủ AI Credit'), findsOneWidget);
    expect(repo.sent, isEmpty);
  });

  testWidgets('polls every 1.5 s, locks the field, previews the result', (
    tester,
  ) async {
    final repo = await _open(tester);
    var left = 1;
    final done = repo.poll;
    repo.poll = () => left-- > 0
        ? const AiGeneration(id: 'g1', status: 'pending', cost: 5)
        : done();
    await _start(tester);
    await tester.tap(find.text('Dùng 5 Credit'));
    await tester.pump();
    await tester.pump();
    expect(_locked(tester), isTrue);
    await tester.pump(_tick - const Duration(milliseconds: 1));
    expect(repo.polls, 0);
    await tester.pump(const Duration(milliseconds: 1));
    expect(repo.polls, 1);
    await tester.pump(_tick);
    expect(repo.polls, 2);
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Bản mới'), findsOneWidget);
    expect(_brief(tester), 'Bản cũ', reason: 'not replaced by itself');
    expect(_locked(tester), isFalse);
    await tester.pumpAndSettle();
    await _tap(tester, 'Dùng kết quả');
    expect(_brief(tester), 'Bản mới');
  });

  testWidgets('keeping the old version leaves the field alone', (tester) async {
    await _open(tester);
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    await tester.pump(_tick);
    await tester.pumpAndSettle();
    await _tap(tester, 'Giữ bản cũ');
    expect(_brief(tester), 'Bản cũ');
    expect(find.text('Tối ưu bằng AI, 5 Credit'), findsOneWidget);
  });

  testWidgets('the sheet can close while the run goes on', (tester) async {
    final repo = await _open(tester);
    await _start(tester);
    await tester.tap(find.text('Dùng 5 Credit'));
    await tester.pump();
    await tester.pump();
    await tester.tap(find.text('Đóng'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('AI đang tối ưu…'), findsOneWidget);
    expect(_locked(tester), isTrue);
    await tester.pump(_tick);
    await tester.pumpAndSettle();
    expect(repo.polls, 1);
    await _tap(tester, 'Xem kết quả AI');
    expect(find.text('Bản mới'), findsOneWidget);
  });

  testWidgets('a failed run says the Credits came back', (tester) async {
    final repo = await _open(tester);
    repo.poll = () => const AiGeneration(id: 'g1', status: 'failed', cost: 5);
    await _start(tester);
    await _tap(tester, 'Dùng 5 Credit');
    await tester.pump(_tick);
    await tester.pumpAndSettle();
    expect(find.text('Chưa tối ưu được. Đã hoàn 5 Credit.'), findsWidgets);
    expect(_locked(tester), isFalse);
  });

  testWidgets('the job form offers it beside the brief', (tester) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.jobCreate);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [billingRepositoryProvider.overrideWithValue(_Billing())],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    final field = find.byKey(const Key('job-description'));
    await tester.ensureVisible(field);
    await tester.enterText(field, 'Cần làm một trang bán hàng');
    await tester.pumpAndSettle();
    expect(find.text('Tối ưu bằng AI, 5 Credit'), findsOneWidget);
  });

  for (final size in const [Size(393, 852), Size(320, 640)]) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('fits ${size.width}x${size.height} at $text', (tester) async {
        await _open(tester, size: size, text: text);
        await _start(tester);
        expect(tester.takeException(), isNull);
        await tester.ensureVisible(find.text('Dùng 5 Credit'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Dùng 5 Credit'));
        await tester.pump(_tick);
        await tester.pumpAndSettle();
        expect(find.text('Dùng kết quả'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
