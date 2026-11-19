import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/inbox/data/inbox_preview.dart';
import 'package:freelance_digital_mobile/features/inbox/data/safety_repository.dart';
import 'package:freelance_digital_mobile/features/inbox/presentation/conversation_screen.dart';

import 'support/api_fakes.dart';

const _neutral = 'Không thể gửi tin nhắn trong cuộc trò chuyện này.';
const _sizes = [Size(393, 852), Size(320, 640)];

class _Repo implements SafetyRepository {
  final blocked = <BlockedUser>[];
  final reports = <(String, String, String, String)>[];

  @override
  Future<void> block(String accountId, {String name = ''}) async =>
      blocked.add((id: accountId, name: name, username: ''));

  @override
  Future<void> unblock(String accountId) async =>
      blocked.removeWhere((u) => u.id == accountId);

  @override
  Future<List<BlockedUser>> blocks() async => List.of(blocked);

  @override
  Future<void> report({
    required ReportKind kind,
    required String targetId,
    required String reason,
    String note = '',
  }) async => reports.add((kind.name, targetId, reason, note));
}

class _RefusingInbox extends InboxPreview {
  @override
  Future<void> send(PreviewConversation conversation, String text) async =>
      throw const ApiException(
        status: 403,
        code: 'CHAT_BLOCKED',
        message: _neutral,
      );
}

void _size(WidgetTester tester, Size size, double text) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
}

Future<(_Repo, InboxPreview, PreviewConversation)> _chat(
  WidgetTester tester, {
  InboxPreview? inbox,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  _size(tester, size, text);
  final repo = _Repo();
  final box = inbox ?? InboxPreview();
  final thread = box.conversation('devstudio')!;
  await tester.pumpWidget(
    ProviderScope(
      overrides: [safetyRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp(
        theme: AppTheme.light(),
        home: ConversationScreen(inbox: box, conversation: thread),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return (repo, box, thread);
}

Future<_Repo> _route(
  WidgetTester tester,
  String path, {
  _Repo? repo,
  Size size = const Size(393, 852),
  double text = 1,
}) async {
  _size(tester, size, text);
  final fake = repo ?? _Repo();
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [safetyRepositoryProvider.overrideWithValue(fake)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return fake;
}

Future<void> _menu(WidgetTester tester) async {
  await tester.tap(find.byTooltip('Tùy chọn hội thoại'));
  await tester.pumpAndSettle();
}

Future<void> _block(WidgetTester tester) async {
  await _menu(tester);
  await tester.tap(find.text('Chặn'));
  await tester.pumpAndSettle();
  await tester.tap(find.widgetWithText(FilledButton, 'Chặn'));
  await tester.pumpAndSettle();
}

Future<void> _openMessageReport(WidgetTester tester) async {
  await tester.longPress(
    find.text('Có nhé, mình đã chuẩn bị hướng dẫn cài đặt.'),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('Báo cáo tin nhắn'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('conversation menu offers report and block', (tester) async {
    await _chat(tester);
    await _menu(tester);
    expect(find.text('Báo cáo'), findsOneWidget);
    expect(find.text('Chặn'), findsOneWidget);
  });

  testWidgets('a message from the other person can be reported', (
    tester,
  ) async {
    final (repo, _, _) = await _chat(tester);
    await _openMessageReport(tester);
    for (final (_, label) in reportReasons) {
      expect(find.text(label), findsOneWidget);
    }
    await tester.tap(find.text('Spam'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Gửi báo cáo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Gửi báo cáo'));
    await tester.pumpAndSettle();
    expect(repo.reports.single.$1, 'message');
    expect(repo.reports.single.$3, 'spam');
    expect(find.text('Đã nhận báo cáo. Prova sẽ xem xét.'), findsOneWidget);
    expect(find.text('Chặn người này'), findsOneWidget);
  });

  testWidgets('your own message has no report action', (tester) async {
    await _chat(tester);
    await tester.longPress(
      find.text('Gói này có hướng dẫn cài đặt không bạn?'),
    );
    await tester.pumpAndSettle();
    expect(find.text('Báo cáo tin nhắn'), findsNothing);
  });

  testWidgets('public profile and job have a report action', (tester) async {
    final repo = await _route(tester, RouteNames.publicProfileOf('linhdao'));
    await tester.tap(find.byTooltip('Tuỳ chọn khác'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Báo cáo'));
    await tester.pumpAndSettle();
    expect(find.text('Gửi báo cáo'), findsOneWidget);

    await _route(tester, RouteNames.jobDetailPath('defi-ui'), repo: repo);
    await tester.tap(find.byTooltip('Tuỳ chọn khác'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Báo cáo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lừa đảo'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Gửi báo cáo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Gửi báo cáo'));
    await tester.pumpAndSettle();
    expect(repo.reports.single.$1, 'job');
    expect(repo.reports.single.$2, 'defi-ui');
  });

  testWidgets('blocking warns, locks the composer and hides calling', (
    tester,
  ) async {
    final (repo, _, _) = await _chat(tester);
    await _menu(tester);
    await tester.tap(find.text('Chặn'));
    await tester.pumpAndSettle();
    expect(find.textContaining('không nhắn tin'), findsOneWidget);
    expect(find.textContaining('không nhận được thông báo'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Chặn'));
    await tester.pumpAndSettle();

    expect(repo.blocked.single.id, 'devstudio');
    expect(find.text('Bạn đã chặn người này'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    expect(find.byTooltip('Gọi điện'), findsNothing);

    await tester.tap(find.text('Bỏ chặn'));
    await tester.pumpAndSettle();
    expect(repo.blocked, isEmpty);
    expect(find.byType(TextField), findsOneWidget);
    expect(find.byTooltip('Gọi điện'), findsOneWidget);
  });

  testWidgets('CHAT_BLOCKED shows neutral text and never says who blocked', (
    tester,
  ) async {
    await _chat(tester, inbox: _RefusingInbox());
    await tester.enterText(find.byType(TextField), 'xin chào');
    await tester.pump();
    await tester.tap(find.byTooltip('Gửi tin nhắn'));
    await tester.pumpAndSettle();
    expect(find.text(_neutral), findsWidgets);
    expect(find.byType(TextField), findsNothing);
    expect(find.byTooltip('Gọi điện'), findsNothing);
    expect(find.text('Bỏ chặn'), findsNothing);
    expect(find.text('Bạn đã chặn người này'), findsNothing);
  });

  testWidgets('settings lists blocked people and unblocks in one tap', (
    tester,
  ) async {
    final repo = _Repo()
      ..blocked.add((id: 'u1', name: 'Linh Nguyễn', username: 'linh'));
    await _route(tester, RouteNames.settings, repo: repo);
    await tester.ensureVisible(find.text('Người đã chặn'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Người đã chặn'));
    await tester.pumpAndSettle();
    expect(find.text('Linh Nguyễn'), findsOneWidget);
    await tester.tap(find.text('Bỏ chặn'));
    await tester.pumpAndSettle();
    expect(repo.blocked, isEmpty);
    expect(find.text('Linh Nguyễn'), findsNothing);
    expect(find.text('Bạn chưa chặn ai.'), findsOneWidget);
  });

  for (final size in _sizes) {
    for (final text in const [1.0, 1.3]) {
      testWidgets('safety UI fits ${size.width}x${size.height} at $text', (
        tester,
      ) async {
        await _chat(tester, size: size, text: text);
        await _openMessageReport(tester);
        expect(tester.takeException(), isNull);
        await tester.tap(find.text('Spam'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Gửi báo cáo'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Gửi báo cáo'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.tap(find.text('Xong'));
        await tester.pumpAndSettle();
        await _block(tester);
        expect(find.text('Bạn đã chặn người này'), findsOneWidget);
        expect(tester.takeException(), isNull);

        final repo = _Repo()
          ..blocked.add((
            id: 'u1',
            name: 'Một cái tên hiển thị rất dài của người dùng Prova',
            username: 'linh',
          ));
        await _route(
          tester,
          RouteNames.settingsBlocked,
          repo: repo,
          size: size,
          text: text,
        );
        expect(find.text('Bỏ chặn'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }

  test('the API repository calls the chat safety endpoints', () async {
    final (api, adapter) = client(
      (r) => r.path.endsWith('/blocks')
          ? json(
              200,
              ok([
                {
                  'user': {'id': 'u1', 'name': 'Linh', 'username': 'linh'},
                  'blocked_at': '2026-11-18T00:00:00Z',
                },
              ]),
            )
          : json(200, ok({'report_id': 'r1'})),
      FakeTokens('t'),
    );
    final repo = ApiSafetyRepository(api);
    await repo.block('u1');
    await repo.unblock('u1');
    final people = await repo.blocks();
    await repo.report(
      kind: ReportKind.message,
      targetId: 'm1',
      reason: 'spam',
      note: ' rác ',
    );
    expect(people.single.name, 'Linh');
    expect(adapter.requests.map((r) => '${r.method} ${r.path}'), [
      'PUT /chat/blocks/u1',
      'DELETE /chat/blocks/u1',
      'GET /chat/blocks',
      'POST /chat/reports',
    ]);
    expect(adapter.requests.last.data, {
      'target_kind': 'message',
      'target_id': 'm1',
      'reason': 'spam',
      'note': 'rác',
    });
  });
}
