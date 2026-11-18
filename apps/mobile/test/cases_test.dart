import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/cases/data/cases_repository.dart';

import 'support/api_fakes.dart';

import 'package:freelance_digital_mobile/features/cases/providers/cases_providers.dart';

import 'package:freelance_digital_mobile/core/utils/formatters.dart';

Map<String, Object?> _case(String status, {String role = 'seller'}) => {
  'case': {
    'case_no': 'DSP-1',
    'kind': 'order_dispute',
    'status': status,
    'order_id': 'o1',
    'deadline_at': '2026-11-15T00:00:00Z',
    'created_at': '2026-11-13T00:00:00Z',
  },
  'your_role': role,
  'messages': [
    {
      'party': 'buyer',
      'body': 'Thiếu file',
      'created_at': '2026-11-13T00:00:00Z',
    },
  ],
  'evidence': <Object>[],
  'decisions': <Object>[],
};

Future<GoRouter> _open(WidgetTester tester, String path) async {
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(child: MaterialApp.router(routerConfig: router)),
  );
  await tester.pumpAndSettle();
  return router;
}

void main() {
  test('post_release_case_parses_amounts_and_has_no_analysis_step', () {
    final d = DisputeCase.fromApi({
      'case_no': 'DSP-2',
      'kind': 'post_release',
      'status': 'IN_REVIEW',
      'amount': '50000',
      'max_amount': '90000',
    });
    expect(d.postRelease, isTrue);
    expect(d.amountVnd, 50000);
    expect(d.maxAmountVnd, 90000);
    final statuses = casePartyStepsFor(d.kind).expand((s) => s.$2);
    expect(statuses, isNot(contains('ANALYZING')));
    expect(
      casePartyStepsFor('order_dispute').expand((s) => s.$2),
      contains('ANALYZING'),
    );
  });

  testWidgets('post_release_case_shows_its_amounts', (tester) async {
    final router = createAppRouter(
      initialLocation: RouteNames.casePath('DSP-2'),
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          caseDetailProvider('DSP-2').overrideWith(
            (_) async => CaseDetail(
              role: 'buyer',
              dispute: DisputeCase.fromApi({
                'case_no': 'DSP-2',
                'kind': 'post_release',
                'status': 'CLOSED',
                'order_id': 'o1',
                'amount': '50000',
                'max_amount': '90000',
              }),
            ),
          ),
          claimApprovedProvider('o1').overrideWith((_) async => 40000),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Khiếu nại sau hoàn tất'), findsOneWidget);
    expect(find.text('Yêu cầu hoàn'), findsOneWidget);
    expect(find.text(formatVnd(50000)), findsOneWidget);
    expect(find.text(formatVnd(90000)), findsOneWidget);
    expect(find.text('Được duyệt'), findsOneWidget);
    expect(find.text(formatVnd(40000)), findsOneWidget);
  });

  test('ApiCasesRepository reads /me/cases and a case', () async {
    final (api, adapter) = client(
      (r) => switch (r.path) {
        '/me/cases' => json(
          200,
          ok({
            'cases': [(_case('AWAITING_SELLER')['case'])],
          }),
        ),
        _ => json(200, ok(_case('AWAITING_SELLER'))),
      },
      FakeTokens('t'),
    );
    final repo = ApiCasesRepository(api);
    final mine = await repo.mine();
    expect(mine.single.caseNo, 'DSP-1');
    expect(mine.single.orderId, 'o1');
    final c = await repo.get('DSP-1');
    expect(c.role, 'seller');
    expect(c.canRespond, isTrue);
    expect(c.canWithdraw, isFalse);
    expect(c.messages.single.body, 'Thiếu file');
    expect(adapter.requests.last.path, '/cases/DSP-1');
  });

  test('seller offer sends the fix date and the message', () async {
    final (api, adapter) = client((_) => json(200, ok({})), FakeTokens('t'));
    await ApiCasesRepository(api).sellerRespond(
      'DSP-1',
      'offer',
      message: ' Sửa trong 3 ngày ',
      fixDueAt: DateTime.utc(2026, 11, 16, 16, 59),
    );
    final r = adapter.requests.single;
    expect(r.path, '/cases/DSP-1/seller-response');
    expect(r.data, {
      'action': 'offer',
      'message': 'Sửa trong 3 ngày',
      'fix_due_at': '2026-11-16T16:59:00.000Z',
    });
  });

  test('evidence file declares, uploads and completes', () async {
    final (api, adapter) = client(
      (r) => switch (r.path) {
        '/cases/DSP-1/evidence' => json(
          201,
          ok({
            'evidence': {'id': 'e1'},
            'upload_url': 'https://s3.example/put',
          }),
        ),
        'https://s3.example/put' => ResponseBody.fromString('', 200),
        _ => json(200, ok({'id': 'e1'})),
      },
      FakeTokens('t'),
    );
    final id = await ApiCasesRepository(
      api,
    ).evidenceFile('DSP-1', 'shot.PNG', Uint8List.fromList([1, 2, 3]));
    expect(id, 'e1');
    expect((adapter.requests.first.data as Map)['kind'], 'screenshot');
    expect(adapter.requests.last.path, '/cases/DSP-1/evidence/e1/complete');
  });

  test('a buyer can withdraw only while the seller has not answered', () {
    CaseDetail at(String s) => CaseDetail.fromApi(_case(s, role: 'buyer'));
    expect(at('AWAITING_SELLER').canWithdraw, isTrue);
    expect(at('AWAITING_SELLER').canRespond, isFalse);
    expect(at('NEGOTIATING').canAnswerOffer, isTrue);
    expect(at('CLOSED').open, isFalse);
  });

  testWidgets('cases list opens the demo case; buyer sends a message', (
    tester,
  ) async {
    await _open(tester, RouteNames.cases);
    expect(find.text('DSP-E5PL7'), findsOneWidget);
    await tester.tap(find.text('DSP-E5PL7'));
    await tester.pumpAndSettle();
    expect(find.text('Khiếu nại DSP-E5PL7'), findsOneWidget);
    expect(find.text('Bạn là người mua'), findsOneWidget);
    expect(find.text('Rút khiếu nại'), findsOneWidget);
    expect(find.text('Trả lời khiếu nại'), findsNothing);
    await tester.enterText(find.byKey(const Key('case-message')), 'Đã gửi ảnh');
    await tester.tap(find.byTooltip('Gửi tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text('Đã gửi ảnh'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('disputed order links to its case', (tester) async {
    await _open(tester, RouteNames.orderDetailPath('o3'));
    await tester.ensureVisible(find.text('Xem khiếu nại'));
    await tester.tap(find.text('Xem khiếu nại'));
    await tester.pumpAndSettle();
    expect(find.text('Khiếu nại DSP-E5PL7'), findsOneWidget);
  });
}
