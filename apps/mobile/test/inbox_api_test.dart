import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/inbox/data/inbox_preview.dart';
import 'package:freelance_digital_mobile/features/inbox/data/notification_text.dart';
import 'package:freelance_digital_mobile/features/inbox/presentation/conversation_screen.dart';

import 'support/api_fakes.dart';

const _kinds = [
  'chat.call_missed',
  'chat.message',
  'job.proposal_submitted',
  'job.proposal_withdrawn',
  'job.proposal_rejected',
  'job.invitation_created',
  'job.updated',
  'job.nda_version_created',
  'job.closed',
  'job.removed_by_moderation',
  'job.contract_sent',
  'job.contract_changed',
  'job.contract_party_signed',
  'job.contract_signed',
  'job.contract_declined',
  'job.contract_cancelled',
  'job.contract_terminated',
  'job.contract_termination_response',
  'job.contract_start_planned',
  'job.contract_progress',
  'job.contract_reminder',
  'job.contract_overdue',
  'job.delivery_submitted',
  'job.delivery_revision_requested',
  'job.delivery_accepted',
  'job.contract_completed',
  'job.reopened',
  'asset.detection_completed',
  'asset.registry_confirmed',
];

Map<String, Object?> _thread({int unread = 1, int peerRead = 0}) => {
  'id': 'c1',
  'peer': {'id': 'p1', 'name': 'Linh Đào', 'online': true},
  'last_message': 'Chào bạn',
  'last_context': {'kind': 'order', 'id': 'o1'},
  'unread': unread,
  'peer_read': peerRead,
  'archived': false,
  'updated_at': '2026-11-13T03:00:00Z',
};

(ApiInbox, FakeAdapter) _inbox({int peerRead = 0}) {
  final (api, adapter) = client(
    (r) => switch ((r.method, r.path)) {
      ('GET', '/chat/conversations') =>
        r.queryParameters['archived'] == 'true'
            ? json(200, ok(<Object>[]))
            : json(200, ok([_thread(peerRead: peerRead)])),
      ('GET', '/me/notifications') => json(
        200,
        ok({
          'unread_count': 1,
          'items': [
            {
              'id': 'n1',
              'kind': 'job.contract_sent',
              'data': {'job_title': 'App', 'version': '2', 'contract_id': 'k1'},
              'created_at': '2026-11-13T03:00:00Z',
              'read_at': null,
            },
          ],
        }),
      ),
      ('GET', '/chat/conversations/c1/messages') => json(
        200,
        ok([
          {
            'id': 'm2',
            'sender_id': 'me',
            'sequence': 2,
            'body': 'Mình gửi file',
            'created_at': '2026-11-13T03:01:00Z',
          },
          {
            'id': 'm1',
            'sender_id': 'p1',
            'sequence': 1,
            'body': 'Chào bạn',
            'created_at': '2026-11-13T03:00:00Z',
          },
        ]),
      ),
      ('GET', '/chat/conversations/c1/contexts') => json(
        200,
        ok([
          {'kind': 'order', 'id': 'o1', 'title': 'Dashboard Admin'},
        ]),
      ),
      ('GET', '/chat/conversations/c1') => json(200, ok(_thread())),
      _ => json(200, ok({'id': 'c1'})),
    },
    FakeTokens('t'),
  );
  return (ApiInbox(api), adapter);
}

void main() {
  test('every stored kind has its own wording', () {
    final texts = {
      for (final k in _kinds)
        k: notificationText(k, const {'job_title': 'App'}),
    };
    expect(texts.values, isNot(contains('Bạn có thông báo mới')));
    expect(notificationText('unknown.kind', const {}), 'Bạn có thông báo mới');
    expect(
      notificationText('job.updated', const {
        'job_title': 'App',
        'fields': 'budget_min_vnd,budget_max_vnd,deadline',
        'important': '1',
      }),
      'Client đã sửa job “App”: ngân sách, hạn chót — hãy xác nhận lại đề xuất',
    );
  });

  test('notifications open the matching screen', () {
    expect(
      notificationRoute('job.delivery_submitted', const {'contract_id': 'k1'}),
      RouteNames.contractPath('k1'),
    );
    expect(
      notificationRoute('chat.message', const {'conversation_id': 'c1'}),
      RouteNames.chatThreadPath('c1'),
    );
    expect(
      notificationRoute('job.nda_version_created', const {'job_id': 'j1'}),
      RouteNames.jobDetailPath('j1'),
    );
    expect(notificationRoute('job.closed', const {}), RouteNames.jobList);
    expect(
      notificationRoute('asset.registry_confirmed', const {}),
      RouteNames.myAssets,
    );
  });

  test('refresh maps threads and notifications; reading posts', () async {
    final (inbox, adapter) = _inbox();
    await inbox.refresh();
    final c = inbox.conversations.single;
    expect(c.name, 'Linh Đào');
    expect(c.subject, 'Trao đổi về đơn hàng');
    expect(inbox.unreadMessages, 1);
    final n = inbox.notifications.single;
    expect(n.title, contains('phiên bản 2'));
    expect(n.route, RouteNames.contractPath('k1'));
    expect(inbox.unreadNotifications, 1);
    inbox.markNotificationRead(n);
    expect(inbox.isRead(n), isTrue);
    expect(inbox.unreadNotifications, 0);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(
      adapter.requests.map((r) => r.path),
      contains('/me/notifications/n1/read'),
    );
  });

  test('messages load in order; send posts and marks seen', () async {
    final (inbox, adapter) = _inbox(peerRead: 2);
    await inbox.refresh();
    final c = inbox.conversations.single;
    await inbox.loadMessages(c);
    expect(c.messages.map((m) => m.text), ['Chào bạn', 'Mình gửi file']);
    expect(c.subject, 'Dashboard Admin');
    expect(c.messages.last.isMine, isTrue);
    expect(c.seen(c.messages.last), isTrue);
    inbox.markConversationRead(c);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(adapter.requests.firstWhere((r) => r.path.endsWith('/read')).data, {
      'sequence': 2,
    });
    await inbox.send(c, 'Ok');
    final post = adapter.requests.firstWhere(
      (r) => r.method == 'POST' && r.path.endsWith('/messages'),
    );
    expect((post.data as Map)['body'], 'Ok');
    expect(
      (post.data as Map)['client_id'],
      matches(RegExp(r'^[0-9a-f-]{36}$')),
    );
  });

  test('archive moves the thread and posts the flag', () async {
    final (inbox, adapter) = _inbox();
    await inbox.refresh();
    final c = inbox.conversations.single;
    inbox.setArchived(c, true);
    expect(inbox.conversations, isEmpty);
    expect(inbox.archivedConversations.single.id, 'c1');
    await Future<void>.delayed(const Duration(milliseconds: 20));
    final RequestOptions r = adapter.requests.firstWhere(
      (r) => r.path == '/chat/conversations/c1/archive',
    );
    expect(r.data, {'archived': true});
  });

  testWidgets('a thread not loaded yet opens from its id', (tester) async {
    final (inbox, _) = _inbox();
    await tester.pumpWidget(
      MaterialApp(
        home: ConversationLoader(inbox: inbox, id: 'c1'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Linh Đào'), findsOneWidget);
    expect(find.text('Mình gửi file'), findsOneWidget);
    expect(find.text('Dashboard Admin'), findsOneWidget);
  });

  testWidgets('the call button offers voice or video', (tester) async {
    final (inbox, _) = _inbox();
    await tester.pumpWidget(
      MaterialApp(
        home: ConversationLoader(inbox: inbox, id: 'c1'),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Gọi điện'));
    await tester.pumpAndSettle();
    expect(find.text('Gọi thoại'), findsOneWidget);
    expect(find.text('Gọi video'), findsOneWidget);
    inbox.calls.dispose();
  });
}
