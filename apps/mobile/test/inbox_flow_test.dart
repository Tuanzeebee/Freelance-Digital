import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

import '../tool/preview_fonts.dart';

Finder get _inboxScroll => find
    .descendant(of: find.byType(ListView), matching: find.byType(Scrollable))
    .first;

Future<void> _tapVisible(WidgetTester tester, Finder target) async {
  if (target.hitTestable().evaluate().isEmpty) {
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
  }
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<GoRouter> _pumpApp(
  WidgetTester tester, {
  String initialLocation = RouteNames.home,
}) async {
  await loadAppFonts(tester);
  tester.view.physicalSize = const Size(320, 568);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  final router = createAppRouter(initialLocation: initialLocation);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        theme: AppTheme.light(),
        routerConfig: router,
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
  return router;
}

void main() {
  testWidgets('Inbox filters unread threads and updates the active tab badge', (
    tester,
  ) async {
    await _pumpApp(tester, initialLocation: RouteNames.inbox);

    expect(find.byType(ProvaWordmark), findsOneWidget);
    final navigation = find.byType(HomeBottomNav);
    expect(tester.widget<HomeBottomNav>(navigation).unreadMessages, 3);
    final readThread = find.text('Minh Trần');
    await tester.scrollUntilVisible(readThread, 100, scrollable: _inboxScroll);
    expect(readThread, findsOneWidget);

    final filters = find.text('Chưa đọc');
    await _tapVisible(tester, filters);
    expect(find.text('Minh Trần'), findsNothing);
    expect(find.text('DevStudio'), findsOneWidget);

    await _tapVisible(tester, find.text('DevStudio'));
    expect(find.text('Đang hoạt động'), findsOneWidget);
    expect(navigation, findsNothing);

    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(find.text('DevStudio'), findsNothing);
    expect(find.text('Linh Nguyễn'), findsOneWidget);
    expect(tester.widget<HomeBottomNav>(navigation).unreadMessages, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Emoji picker inserts into the draft and can send it', (
    tester,
  ) async {
    await _pumpApp(
      tester,
      initialLocation: RouteNames.chatThreadPath('devstudio'),
    );

    await tester.enterText(find.byType(TextField), 'Cảm ơn ');
    final composer = tester.widget<TextField>(find.byType(TextField));
    composer.controller!.selection = const TextSelection.collapsed(offset: 7);
    await tester.tap(find.byTooltip('Biểu cảm'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('🙌'));
    await tester.pumpAndSettle();
    expect(composer.controller!.text, 'Cảm ơn 🙌');

    await tester.tap(find.byTooltip('Gửi tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text('Cảm ơn 🙌').hitTestable(), findsOneWidget);
    expect(composer.controller!.text, isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Inbox opens a thread and keeps the sent preview on return', (
    tester,
  ) async {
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
    await tester.scrollUntilVisible(
      find.text('Không tìm thấy hội thoại').hitTestable(),
      100,
      scrollable: _inboxScroll,
    );
    expect(find.text('Không tìm thấy hội thoại').hitTestable(), findsOneWidget);
    await tester.ensureVisible(find.byType(TextField));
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
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      'dashboard',
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Bell opens the linked conversation and clears its unread badge',
    (tester) async {
      await _pumpApp(tester);

      await tester.tap(find.byTooltip('Thông báo'));
      await tester.pumpAndSettle();
      expect(find.text('Thông báo'), findsOneWidget);
      expect(find.text('3 thông báo chưa đọc'), findsOneWidget);

      final notification = find.text('Tin nhắn từ DevStudio');
      await _tapVisible(tester, notification);
      expect(find.text('DevStudio'), findsOneWidget);

      await tester.tap(find.byTooltip('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.text('2 thông báo chưa đọc'), findsOneWidget);
      await _tapVisible(tester, find.text('Chưa đọc'));
      expect(find.text('Tin nhắn từ DevStudio'), findsNothing);
      expect(find.text('Tin nhắn từ Linh Nguyễn'), findsOneWidget);

      await _tapVisible(tester, find.text('Đọc tất cả'));
      expect(find.text('Bạn đã đọc tất cả thông báo.'), findsOneWidget);

      await _tapVisible(tester, find.byTooltip('Quay lại'));
      expect(
        find.bySemanticsLabel('Không có thông báo chưa đọc'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );
}
