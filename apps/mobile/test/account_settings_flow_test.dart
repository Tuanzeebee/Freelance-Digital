import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> _open(WidgetTester tester, String path) async {
  tester.view.physicalSize = const Size(320, 568);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        routerConfig: router,
        theme: AppTheme.light(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: const TextScaler.linear(1.5),
            padding: const EdgeInsets.only(top: 24, bottom: 24),
          ),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Profile opens TOTP and confirms only the demo code', (
    tester,
  ) async {
    await _open(tester, RouteNames.profile);
    expect(find.byTooltip('Quay lại'), findsNothing);
    await _tap(tester, find.text('Xác thực 2 lớp'));
    expect(find.text('Xác thực 2 lớp (2FA / TOTP)'), findsOneWidget);
    expect(find.byType(ProvaWordmark), findsOneWidget);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(find.text('Cài đặt tài khoản'), findsOneWidget);
    await _tap(tester, find.text('Xác thực 2 lớp'));

    final input = find.byKey(const Key('account-totp-code'));
    await tester.ensureVisible(input);
    await tester.enterText(input, '000000');
    await _tap(tester, find.text('Xác nhận và kích hoạt'));
    expect(find.text('Mã dùng thử không đúng.'), findsOneWidget);
    await tester.enterText(input, '123456');
    await _tap(tester, find.text('Xác nhận và kích hoạt'));
    expect(find.text('demo-1111'), findsOneWidget);
    await _tap(tester, find.text('Tôi đã lưu mã'));
    expect(find.text('2FA đang bật'), findsOneWidget);
  });

  testWidgets('Skill tags search and update the Freelancer profile', (
    tester,
  ) async {
    await _open(tester, '/profile/skills');
    expect(find.text('Thiết lập skill tags'), findsOneWidget);
    await _tap(tester, find.text('Xóa tất cả'));
    await tester.enterText(
      find.byKey(const Key('account-skill-search')),
      'python',
    );
    await tester.pumpAndSettle();
    await _tap(tester, find.text('Python'));
    await _tap(tester, find.text('Lưu kỹ năng'));
    expect(find.text('Hồ sơ cá nhân'), findsOneWidget);
    expect(find.text('Python'), findsOneWidget);
  });

  testWidgets(
    'Passport KYC requires front image and selfie before demo review',
    (tester) async {
      await _open(tester, '/profile/kyc');
      expect(find.text('Xác minh danh tính (KYC)'), findsOneWidget);
      await _tap(tester, find.text('Hộ chiếu'));
      expect(find.text('Mặt sau'), findsNothing);
      await _tap(tester, find.text('Gửi xác minh'));
      expect(
        find.text('Vui lòng chụp đủ ảnh giấy tờ và chân dung.'),
        findsOneWidget,
      );
      for (final (key, text) in [
        ('kyc-name', 'NGUYEN VAN A'),
        ('kyc-dob', '03/02/1999'),
        ('kyc-number', 'B1234567'),
      ]) {
        final field = find.byKey(Key(key));
        await tester.ensureVisible(field);
        await tester.enterText(field, text);
      }
      await _tap(tester, find.text('Không thời hạn'));
      await _tap(tester, find.text('Trang thông tin'));
      await _tap(tester, find.text('Đồng ý và tiếp tục'));
      await _tap(tester, find.text('Dùng ảnh mẫu'));
      await _tap(tester, find.byKey(const Key('kyc-consent')));
      await _tap(tester, find.text('Chụp chân dung'));
      expect(find.text('DEMO42'), findsOneWidget);
      await _tap(tester, find.text('Dùng ảnh mẫu'));
      await _tap(tester, find.text('Gửi xác minh'));
      expect(find.text('Hồ sơ đang chờ duyệt'), findsOneWidget);
      expect(find.text('Đã xác minh'), findsNothing);
    },
  );

  testWidgets('Demo order can be reviewed once (X20)', (tester) async {
    await _open(tester, '/profile/reviews');
    expect(find.text('Đánh giá & nhận xét'), findsOneWidget);
    expect(find.text('Đơn #demo-ord'), findsOneWidget);
    await _tap(tester, find.byTooltip('5 sao'));
    expect(find.text('5 / 5 sao'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('account-review-comment')),
      'Giao tiếp rõ ràng.',
    );
    await _tap(tester, find.text('Gửi đánh giá'));
    expect(find.text('Đã gửi đánh giá.'), findsOneWidget);
    expect(find.text('Chưa có đơn nào chờ đánh giá.'), findsOneWidget);
  });
}
