import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

Future<GoRouter> _pumpApp(
  WidgetTester tester, {
  String initialLocation = RouteNames.home,
}) async {
  tester.view.physicalSize = const Size(320, 568);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final router = createAppRouter(initialLocation: initialLocation);
  addTearDown(router.dispose);
  await tester.pumpWidget(MaterialApp.router(
    theme: AppTheme.light(),
    routerConfig: router,
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(context).copyWith(
        textScaler: const TextScaler.linear(1.5),
        padding: const EdgeInsets.only(top: 24, bottom: 24),
      ),
      child: child!,
    ),
  ));
  await tester.pumpAndSettle();
  return router;
}

void main() {
  testWidgets('Inbox opens a thread and keeps the sent preview on return',
      (tester) async {
    final router = await _pumpApp(tester, initialLocation: RouteNames.login);

    final preview = find.text('Xem trước Prova');
    await tester.ensureVisible(preview);
    await tester.pumpAndSettle();
    await tester.tap(preview);
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'dashboard');
    router.pop();
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text('Hộp thư'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'không có kết quả');
    await tester.pumpAndSettle();
    expect(find.text('Không tìm thấy hội thoại'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'devstudio');
    await tester.pumpAndSettle();
    expect(find.text('DevStudio'), findsOneWidget);
    expect(find.text('Linh Nguyễn'), findsNothing);

    await tester.tap(find.text('DevStudio'));
    await tester.pumpAndSettle();
    final sendButton = find.byWidgetPredicate(
      (widget) => widget is IconButton && widget.tooltip == 'Gửi tin nhắn',
    );
    expect(tester.widget<IconButton>(sendButton).onPressed, isNull);

    tester.view.viewInsets = const FakeViewPadding(bottom: 220);
    await tester.enterText(find.byType(TextField), '  Mình cần bản demo.  ');
    await tester.pumpAndSettle();
    expect(sendButton.hitTestable(), findsOneWidget);
    await tester.tap(sendButton);
    await tester.pumpAndSettle();
    expect(find.text('Mình cần bản demo.'), findsOneWidget);

    tester.view.resetViewInsets();
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('Hộp thư'), findsOneWidget);
    expect(find.text('Mình cần bản demo.'), findsOneWidget);

    await tester.tap(find.text('Trang chủ'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Tìm kiếm'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text,
        'dashboard');
    expect(tester.takeException(), isNull);
  });

  testWidgets('Bell opens the linked conversation and clears its unread badge',
      (tester) async {
    await _pumpApp(tester);

    await tester.tap(find.byTooltip('Thông báo'));
    await tester.pumpAndSettle();
    expect(find.text('Thông báo'), findsOneWidget);
    expect(find.text('3 thông báo chưa đọc'), findsOneWidget);

    await tester.tap(find.text('Tin nhắn từ DevStudio'));
    await tester.pumpAndSettle();
    expect(find.text('DevStudio'), findsOneWidget);

    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('2 thông báo chưa đọc'), findsOneWidget);
    await tester.tap(find.text('Chưa đọc'));
    await tester.pumpAndSettle();
    expect(find.text('Tin nhắn từ DevStudio'), findsNothing);
    expect(find.text('Tin nhắn từ Linh Nguyễn'), findsOneWidget);

    await tester.tap(find.text('Đọc tất cả'));
    await tester.pumpAndSettle();
    expect(find.text('Bạn đã đọc tất cả thông báo.'), findsOneWidget);

    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(
        find.bySemanticsLabel('Không có thông báo chưa đọc'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
