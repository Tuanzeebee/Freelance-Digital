import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/providers/profile_providers.dart';

import 'support/profile_fakes.dart';

ReviewEligibility order(
  String id, {
  bool iAmBuyer = true,
  bool buyerReviewed = false,
  bool sellerReviewed = false,
}) => ReviewEligibility(
  escrowId: id,
  buyerId: iAmBuyer ? 'p-vy' : 'other',
  sellerId: iAmBuyer ? 'other' : 'p-vy',
  completedAt: DateTime.utc(2026, 11, 1),
  reviewDeadline: DateTime.utc(2026, 12, 1),
  buyerReviewed: buyerReviewed,
  sellerReviewed: sellerReviewed,
  amount: const Money(currency: 'VND', amount: '1500000'),
);

Future<FakeProfileRepository> openReviews(
  WidgetTester tester,
  List<ReviewEligibility> eligible,
) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final fake = FakeProfileRepository()..eligible = eligible;
  final router = createAppRouter(initialLocation: RouteNames.profileReviews);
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
  testWidgets('lists_orders_waiting_for_my_review', (tester) async {
    await openReviews(tester, [
      order('aaaaaaaa-1111'),
      order('bbbbbbbb-2222', iAmBuyer: false),
      order('cccccccc-3333', buyerReviewed: true), // I already reviewed
    ]);
    expect(find.text('Đơn #aaaaaaaa'), findsOneWidget);
    expect(find.text('Đơn #bbbbbbbb'), findsOneWidget);
    expect(find.text('Đơn #cccccccc'), findsNothing);
    expect(find.text('Bạn là người mua · 1.500.000đ'), findsOneWidget);
    expect(find.text('Bạn là người bán · 1.500.000đ'), findsOneWidget);
    // The order decides the side: no role picker (X20).
    expect(find.text('Vai của bạn'), findsNothing);
  });

  testWidgets('submit_posts_review_and_removes_order', (tester) async {
    final fake = await openReviews(tester, [order('aaaaaaaa-1111')]);
    await tap(tester, find.text('Đơn #aaaaaaaa'));
    await tap(tester, find.byTooltip('5 sao'));
    await tester.enterText(
      find.byKey(const Key('account-review-comment')),
      'Tuyệt vời',
    );
    await tap(tester, find.text('Gửi đánh giá'));
    expect(fake.calls, contains('review:aaaaaaaa-1111:5:Tuyệt vời'));
    expect(find.text('Đã gửi đánh giá.'), findsOneWidget);
    expect(find.text('Đơn #aaaaaaaa'), findsNothing);
  });

  testWidgets('already_reviewed_or_closed_errors_are_shown', (tester) async {
    final fake = await openReviews(tester, [order('aaaaaaaa-1111')]);
    fake.failures['review'] = const ApiException(
      status: 409,
      code: 'REVIEW_WINDOW_CLOSED',
      message: 'Đã hết hạn đánh giá đơn hàng này.',
    );
    await tap(tester, find.text('Đơn #aaaaaaaa'));
    await tester.enterText(
      find.byKey(const Key('account-review-comment')),
      'Ổn',
    );
    await tap(tester, find.text('Gửi đánh giá'));
    expect(find.text('Đã hết hạn đánh giá đơn hàng này.'), findsOneWidget);
  });

  testWidgets('empty_state', (tester) async {
    await openReviews(tester, []);
    expect(find.text('Chưa có đơn nào chờ đánh giá.'), findsOneWidget);
    expect(find.text('Gửi đánh giá'), findsNothing);
  });

  testWidgets('received_reviews_are_listed', (tester) async {
    await openReviews(tester, []);
    expect(find.text('Đánh giá trên hồ sơ'), findsOneWidget);
    expect(find.text('Làm rất tốt'), findsOneWidget);
    expect(find.text('Lê Hoàng Nam'), findsNothing); // sample review gone
  });
}
