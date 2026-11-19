import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/utils/formatters.dart';
import 'package:freelance_digital_mobile/features/cases/data/cases_repository.dart';
import 'package:freelance_digital_mobile/features/cases/providers/cases_providers.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/problem_report.dart';
import 'package:freelance_digital_mobile/features/orders/presentation/widgets/post_release_card.dart';
import 'package:freelance_digital_mobile/features/orders/presentation/widgets/problem_report_sheet.dart';
import 'package:freelance_digital_mobile/shared/media/open_file.dart';

PickedFile _file(String name, [int size = 4]) =>
    (name: name, bytes: Uint8List(size));

final _deadline = DateTime(2026, 12, 1);

PostRelease _pr({
  bool available = true,
  String blocked = '',
  OrderClaim? claim,
  int max = 90000,
}) => PostRelease(
  available: available,
  blocked: blocked,
  deadline: _deadline,
  claimDays: 14,
  maxAmountVnd: max,
  claim: claim,
);

Order _order({OrderStatus status = OrderStatus.claimWindow, PostRelease? pr}) =>
    Order(
      id: 'o9',
      code: 'FDA12345678',
      asset: MarketplacePreview.assets.first,
      role: OrderRole.buyer,
      counterpart: 'Pixel Hub',
      createdAt: DateTime(2026, 11, 1),
      status: status,
      postRelease: pr,
    );

class _Orders extends OrdersPreview {
  _Orders({this.caseNo = 'DSP-1'});
  final String? caseNo;
  int looks = 0, disputes = 0, claims = 0;
  String? category;
  int? requested;

  @override
  Future<void> dispute(
    Order order, {
    required String category,
    required String reason,
  }) async {
    disputes++;
    this.category = category;
  }

  @override
  Future<void> claim(
    Order order, {
    required String category,
    required String reason,
    required int requestedVnd,
  }) async {
    claims++;
    requested = requestedVnd;
  }

  @override
  Future<String?> openCaseNo(Order order, String kind) async {
    looks++;
    return caseNo;
  }
}

class _Cases extends PreviewCasesRepository {
  _Cases({this.fail = false});
  final bool fail;
  final sent = <String>[];

  @override
  Future<String> evidenceFile(
    String caseNo,
    String filename,
    Uint8List bytes,
  ) async {
    if (fail) throw StateError('upload failed');
    sent.add(filename);
    return 'e1';
  }
}

Future<void> _pump(
  WidgetTester tester, {
  required Order order,
  required _Orders orders,
  _Cases? cases,
  PostRelease? claim,
  List<PickedFile> picked = const [],
  void Function(String?)? onResult,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        casesRepositoryProvider.overrideWithValue(cases ?? _Cases()),
        pickFilesProvider.overrideWithValue(({extensions}) async => picked),
      ],
      child: MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                final no = await showProblemReportSheet(
                  context,
                  order: order,
                  orders: orders,
                  claim: claim,
                  pollEvery: Duration.zero,
                );
                onResult?.call(no);
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
}

Finder get _next => find.byKey(const Key('problem-next'));
Finder get _submit => find.byKey(const Key('problem-submit'));

bool _enabled(WidgetTester tester, Finder button) =>
    tester.widget<FilledButton>(button).onPressed != null;

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> _toReview(WidgetTester tester, {bool addFile = false}) async {
  await _tap(tester, find.byKey(const Key('problem-category-not_working')));
  await _tap(tester, _next);
  await tester.enterText(
    find.byKey(const Key('problem-reason')),
    'Không chạy được bước cài đặt',
  );
  await tester.pump();
  if (addFile) await _tap(tester, find.text('Thêm bằng chứng'));
  await _tap(tester, _next);
}

void main() {
  group('rules', () {
    test('seven_categories', () {
      expect(disputeCategories.map((c) => c.$1), [
        'not_as_described',
        'not_working',
        'missing_files',
        'corrupted_file',
        'malware',
        'license_issue',
        'other',
      ]);
    });

    test('reason_counts_runes_after_trimming', () {
      expect(reasonValid('  123456789  '), isFalse);
      expect(reasonValid('1234567890'), isTrue);
      expect(reasonValid('đ' * 2000), isTrue);
      expect(reasonValid('đ' * 2001), isFalse);
    });

    test('claim_rejectsAmountAboveMax', () {
      expect(parseClaimAmount('90001', 90000), isNull);
      expect(parseClaimAmount('0', 90000), isNull);
      expect(parseClaimAmount('', 90000), isNull);
      expect(parseClaimAmount('01', 90000), isNull);
    });

    test('claim_acceptsOneToMax', () {
      expect(parseClaimAmount('1', 90000), 1);
      expect(parseClaimAmount('90000', 90000), 90000);
      expect(parseClaimAmount('90.000', 90000), 90000);
    });

    test('evidence_limits', () {
      expect(checkEvidence([_file('a.png'), _file('b.ZIP')]), isNull);
      expect(
        checkEvidence([for (var i = 0; i < 11; i++) _file('a$i.png')]),
        EvidenceError.tooMany,
      );
      expect(
        checkEvidence([_file('a.png', maxEvidenceBytes + 1)]),
        EvidenceError.tooBig,
      );
      expect(checkEvidence([_file('a.exe')]), EvidenceError.type);
      expect(checkEvidence([_file('noextension')]), EvidenceError.type);
    });

    test('waitForCase_stopsAfterTwentyLooks', () async {
      final orders = _Orders(caseNo: null);
      final no = await waitForCase(
        orders,
        _order(),
        'order_dispute',
        every: Duration.zero,
      );
      expect(no, isNull);
      expect(orders.looks, 20);
    });
  });

  group('sheet', () {
    testWidgets('dispute_goes_through_three_steps', (tester) async {
      final orders = _Orders();
      String? result;
      await _pump(
        tester,
        order: _order(),
        orders: orders,
        onResult: (no) => result = no,
      );
      expect(find.text('Bước 1/3'), findsOneWidget);
      expect(_enabled(tester, _next), isFalse);
      await _tap(tester, find.byKey(const Key('problem-category-not_working')));
      expect(_enabled(tester, _next), isTrue);
      await _tap(tester, _next);

      expect(find.text('Bước 2/3'), findsOneWidget);
      await tester.enterText(find.byKey(const Key('problem-reason')), 'ngắn');
      await tester.pump();
      expect(_enabled(tester, _next), isFalse);
      await tester.enterText(
        find.byKey(const Key('problem-reason')),
        'Không chạy được bước cài đặt',
      );
      await tester.pump();
      await _tap(tester, _next);

      expect(find.text('Bước 3/3'), findsOneWidget);
      expect(find.text('Không chạy được'), findsOneWidget);
      expect(_enabled(tester, _submit), isFalse);
      await _tap(tester, find.byKey(const Key('problem-understood')));
      expect(find.text('Gửi khiếu nại'), findsOneWidget);
      await _tap(tester, _submit);
      expect(orders.disputes, 1);
      expect(orders.category, 'not_working');
      expect(result, 'DSP-1');
    });

    testWidgets('back_keeps_what_was_typed', (tester) async {
      await _pump(tester, order: _order(), orders: _Orders());
      await _toReview(tester);
      await _tap(tester, find.text('Quay lại'));
      expect(find.text('Không chạy được bước cài đặt'), findsOneWidget);
    });

    testWidgets('closing_with_input_asks_first', (tester) async {
      await _pump(tester, order: _order(), orders: _Orders());
      await _tap(tester, find.byKey(const Key('problem-category-other')));
      await _tap(tester, find.byTooltip('Đóng'));
      expect(find.text('Bỏ báo cáo này?'), findsOneWidget);
      await _tap(tester, find.text('Tiếp tục nhập'));
      expect(find.text('Bước 1/3'), findsOneWidget);
    });

    testWidgets('claim_sends_the_amount_and_checks_the_max', (tester) async {
      final orders = _Orders();
      await _pump(
        tester,
        order: _order(status: OrderStatus.completed, pr: _pr()),
        orders: orders,
        claim: _pr(),
      );
      await _toReview(tester);
      await _tap(tester, find.byKey(const Key('problem-understood')));
      expect(find.text('Gửi báo lỗi'), findsOneWidget);
      expect(find.textContaining(formatVnd(90000)), findsOneWidget);
      await tester.enterText(find.byKey(const Key('problem-amount')), '90001');
      await tester.pump();
      expect(_enabled(tester, _submit), isFalse);
      await tester.enterText(find.byKey(const Key('problem-amount')), '50000');
      await tester.pump();
      await _tap(tester, _submit);
      expect(orders.claims, 1);
      expect(orders.requested, 50000);
    });

    testWidgets('evidence_uploads_after_the_case_opens', (tester) async {
      final cases = _Cases();
      await _pump(
        tester,
        order: _order(),
        orders: _Orders(),
        cases: cases,
        picked: [_file('loi.png')],
      );
      await _toReview(tester, addFile: true);
      await _tap(tester, find.byKey(const Key('problem-understood')));
      await _tap(tester, _submit);
      expect(cases.sent, ['loi.png']);
    });

    testWidgets('evidenceFailure_keepsCaseAndShowsRetryHint', (tester) async {
      final orders = _Orders();
      String? result;
      await _pump(
        tester,
        order: _order(),
        orders: orders,
        cases: _Cases(fail: true),
        picked: [_file('loi.png')],
        onResult: (no) => result = no,
      );
      await _toReview(tester, addFile: true);
      await _tap(tester, find.byKey(const Key('problem-understood')));
      await _tap(tester, _submit);
      expect(orders.disputes, 1, reason: 'the report stays');
      expect(find.textContaining('Nộp lại ở trang vụ việc'), findsOneWidget);
      expect(find.text('Chưa tải lên được'), findsOneWidget);
      await _tap(tester, find.byKey(const Key('problem-done')));
      expect(result, 'DSP-1');
    });

    testWidgets('caseNeverAppears_stillKeepsTheReport', (tester) async {
      final orders = _Orders(caseNo: null);
      await _pump(
        tester,
        order: _order(),
        orders: orders,
        picked: [_file('loi.png')],
      );
      await _toReview(tester, addFile: true);
      await _tap(tester, find.byKey(const Key('problem-understood')));
      await _tap(tester, _submit);
      expect(orders.disputes, 1);
      expect(orders.looks, 20);
      expect(find.textContaining('Nộp lại ở trang vụ việc'), findsOneWidget);
    });

    for (final (size, text) in [
      (const Size(320, 640), 1.0),
      (const Size(393, 852), 1.3),
      (const Size(320, 640), 1.3),
    ]) {
      testWidgets('sheet_fits_${size.width}_$text', (tester) async {
        await _pump(
          tester,
          order: _order(status: OrderStatus.completed, pr: _pr()),
          orders: _Orders(),
          claim: _pr(),
          size: size,
          text: text,
        );
        await _toReview(tester);
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('post-release card', () {
    Future<void> card(WidgetTester tester, PostRelease pr) => tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(
          body: PostReleaseCard(
            postRelease: pr,
            now: DateTime(2026, 11, 28),
            onReport: () {},
            onOpenCase: () {},
            onOpenAsset: () {},
          ),
        ),
      ),
    );

    OrderClaim claim(String status, [int? approved]) => OrderClaim(
      status: status,
      requestedVnd: 50000,
      approvedVnd: approved,
      createdAt: DateTime(2026, 11, 20),
    );

    testWidgets('available', (tester) async {
      await card(tester, _pr());
      expect(find.text('Báo lỗi sau mua'), findsOneWidget);
      expect(find.textContaining('01/12/2026'), findsOneWidget);
      expect(find.textContaining('còn 3 ngày'), findsOneWidget);
      expect(find.textContaining(formatVnd(90000)), findsOneWidget);
    });

    for (final (blocked, text) in [
      ('RAIL', 'không có khoản giữ lại'),
      ('NO_HOLDBACK', 'không còn khoản giữ lại'),
      ('EXPIRED', 'hết thời hạn'),
    ]) {
      testWidgets('blocked_$blocked', (tester) async {
        await card(tester, _pr(available: false, blocked: blocked));
        expect(find.textContaining(text), findsOneWidget);
        expect(find.text('Mở trang tài sản'), findsOneWidget);
        expect(find.text('Báo lỗi sau mua'), findsNothing);
      });
    }

    for (final (status, approved, text) in [
      ('OPEN', null, 'đang được xử lý'),
      ('UPHELD', 40000, 'hoàn ${formatVnd(40000)}'),
      ('REJECTED', null, 'không được chấp nhận'),
      ('WITHDRAWN', null, 'đã rút'),
    ]) {
      testWidgets('claim_$status', (tester) async {
        await card(
          tester,
          _pr(available: false, claim: claim(status, approved)),
        );
        expect(find.textContaining(text), findsOneWidget);
        expect(find.text('Xem vụ việc'), findsOneWidget);
      });
    }
  });
}
