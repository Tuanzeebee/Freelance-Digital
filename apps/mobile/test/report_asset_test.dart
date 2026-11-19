import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/report_repository.dart';

import 'support/api_fakes.dart';

const _statement = 'Toàn bộ mã nguồn được sao chép từ dự án của tôi.';

ReportInput _input({
  String statement = _statement,
  String url = '',
  bool ack = true,
}) => ReportInput(
  claimType: 'copyright',
  isRightsHolder: true,
  originalUrl: url,
  statement: statement,
  goodFaithAck: ack,
);

class _Repo implements ReportRepository {
  ReportInput? sent;

  @override
  Future<ReportReceipt> submit(String assetId, ReportInput input) async {
    sent = input;
    return (reportId: 'r1', status: 'received', caseNo: 'VIO-9');
  }
}

Future<(GoRouter, _Repo)> _pump(
  WidgetTester tester, {
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final repo = _Repo();
  final router = createAppRouter(
    initialLocation: RouteNames.reportAssetPath('a2'),
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [reportRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return (router, repo);
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pumpAndSettle();
  await tester.tap(f);
  await tester.pumpAndSettle();
}

void main() {
  test('api_body_has_the_server_fields', () async {
    final (api, adapter) = client(
      (_) => json(
        201,
        ok({'report_id': 'r1', 'status': 'received', 'case_no': 'V-1'}),
      ),
      FakeTokens('t'),
    );
    final receipt = await ApiReportRepository(
      api,
    ).submit('a1', _input(url: ' https://a.test/x '));
    final r = adapter.requests.single;
    expect(r.path, '/assets/a1/reports');
    expect(r.data, {
      'claim_type': 'copyright',
      'is_rights_holder': true,
      'original_url': 'https://a.test/x',
      'statement': _statement,
      'good_faith_ack': true,
    });
    expect(receipt.caseNo, 'V-1');
  });

  test('statement_is_30_to_5000_runes', () {
    expect(
      checkReport(_input(statement: 'đ' * 29)),
      ReportFieldError.statement,
    );
    expect(checkReport(_input(statement: 'đ' * 30)), isNull);
    expect(checkReport(_input(statement: 'đ' * 5000)), isNull);
    expect(
      checkReport(_input(statement: 'đ' * 5001)),
      ReportFieldError.statement,
    );
  });

  test('url_is_http_or_https_up_to_2000', () {
    expect(checkReport(_input(url: 'ftp://a.test')), ReportFieldError.url);
    expect(checkReport(_input(url: 'a.test')), ReportFieldError.url);
    expect(
      checkReport(_input(url: 'https://a.test/${'x' * 2000}')),
      ReportFieldError.url,
    );
    expect(checkReport(_input(url: 'http://a.test')), isNull);
  });

  test('good_faith_is_required', () {
    expect(checkReport(_input(ack: false)), ReportFieldError.goodFaith);
  });

  testWidgets('errors_wait_for_the_first_send_then_case_opens', (tester) async {
    final (router, repo) = await _pump(tester);
    expect(find.text('Cần xác nhận để gửi.'), findsNothing);
    await tester.tap(find.byKey(const Key('report-send')));
    await tester.pumpAndSettle();
    expect(find.text('Cần xác nhận để gửi.'), findsOneWidget);
    expect(find.textContaining('Cần từ 30 đến 5000'), findsOneWidget);
    expect(repo.sent, isNull);

    await tester.enterText(
      find.byKey(const Key('report-statement')),
      _statement,
    );
    await tester.pump();
    await _tap(tester, find.byKey(const Key('report-good-faith')));
    await tester.tap(find.byKey(const Key('report-send')));
    await tester.pumpAndSettle();
    expect(repo.sent!.claimType, 'copyright');
    expect(find.textContaining('VIO-9'), findsOneWidget);
    await tester.tap(find.text('Xem vụ việc'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.casePath('VIO-9'));
  });

  testWidgets('asset_menu_opens_the_report', (tester) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(
      initialLocation: RouteNames.projectDetailPath('a2'),
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(child: MaterialApp.router(routerConfig: router)),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Tuỳ chọn khác'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Báo cáo vi phạm'));
    await tester.pumpAndSettle();
    expect(router.state.uri.path, RouteNames.reportAssetPath('a2'));
  });

  for (final (size, text) in [
    (const Size(320, 640), 1.0),
    (const Size(393, 852), 1.3),
    (const Size(320, 640), 1.3),
  ]) {
    testWidgets('form_fits_${size.width}_$text', (tester) async {
      await _pump(tester, size: size, text: text);
      expect(tester.takeException(), isNull);
    });
  }
}
