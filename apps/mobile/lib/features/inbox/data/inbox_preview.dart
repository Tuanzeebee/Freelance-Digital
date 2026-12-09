// vi-only-file: preview-mode demo data stands in for user content.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/session_tokens.dart';
import '../../../core/utils/formatters.dart';
import 'call_controller.dart';
import 'notification_text.dart';
import 'webrtc_link.dart';
import '../../../core/config/app_prefs.dart';

part 'inbox_api.dart';

class PreviewMessage {
  const PreviewMessage(
    this.text,
    this.time, {
    this.isMine = false,
    this.sequence = 0,
    this.attachment,
    this.id = '',
  });

  /// Server id; empty in the demo and until the thread has loaded.
  final String id;
  final String text;
  final String time;
  final bool isMine;

  /// Server order of the message; 0 in the demo.
  final int sequence;

  /// File name of an attached file, if any.
  final String? attachment;
}

/// `Linh Nguyễn` → `LN`.
String initialsOf(String name) => name
    .split(RegExp(r'\s+'))
    .where((word) => word.isNotEmpty)
    .take(2)
    .map((word) => String.fromCharCode(word.runes.first))
    .join()
    .toUpperCase();

/// Someone to start a chat with (`/chat/users`).
typedef ChatPerson = ({String id, String name, String username});

class PreviewConversation {
  PreviewConversation({
    required this.id,
    required this.name,
    required this.initials,
    required this.subject,
    required List<PreviewMessage> messages,
    int unreadCount = 0,
    this.isOnline = false,
    this.peerId = '',
  }) : _messages = List.of(messages),
       _unreadCount = unreadCount;

  final String id;
  final String name;
  final String initials;
  String subject;
  final bool isOnline;
  final String peerId;
  final List<PreviewMessage> _messages;
  int _unreadCount;
  bool _archived = false;
  bool _blockedByMe = false;
  bool _canMessage = true;

  /// The highest sequence the other side has read.
  int _peerRead = 0;

  List<PreviewMessage> get messages => List.unmodifiable(_messages);
  PreviewMessage get latest => _messages.last;
  int get unreadCount => _unreadCount;
  bool get archived => _archived;

  /// The signed-in user blocked the other person.
  bool get blockedByMe => _blockedByMe;

  /// False when either side blocked; says nothing about which one.
  bool get canMessage => _canMessage;

  /// The account to block or report; demo threads only have their own id.
  String get safetyId => peerId.isEmpty ? id : peerId;

  /// The other side has read [message] (only known with a backend).
  bool seen(PreviewMessage message) =>
      message.isMine && message.sequence > 0 && message.sequence <= _peerRead;
}

class PreviewNotification {
  const PreviewNotification({
    required this.title,
    required this.detail,
    required this.time,
    this.conversationId,
    this.id = '',
    this.route,
  });

  final String title;
  final String detail;
  final String time;
  final String? conversationId;
  final String id;

  /// Where tapping it goes (T17); otherwise [conversationId]'s chat.
  final String? route;
}

/// In-memory data shared by the inbox, conversation, and notification routes.
class InboxPreview extends ChangeNotifier {
  final _conversations = <PreviewConversation>[
    PreviewConversation(
      id: 'devstudio',
      name: 'DevStudio',
      initials: 'DS',
      subject: 'Bộ mã nguồn website bán hàng',
      unreadCount: 2,
      isOnline: true,
      messages: const [
        PreviewMessage(
          'Chào bạn! Mình có thể hỗ trợ gì về bộ mã nguồn?',
          '10:36',
        ),
        PreviewMessage(
          'Gói này có hướng dẫn cài đặt không bạn?',
          '10:39',
          isMine: true,
        ),
        PreviewMessage('Có nhé, mình đã chuẩn bị hướng dẫn cài đặt.', '10:42'),
      ],
    ),
    PreviewConversation(
      id: 'linh-nguyen',
      name: 'Linh Nguyễn',
      initials: 'LN',
      subject: 'Thiết kế giao diện ứng dụng',
      unreadCount: 1,
      messages: const [
        PreviewMessage('Bạn rảnh trao đổi về yêu cầu thiết kế chứ?', '09:15'),
      ],
    ),
    PreviewConversation(
      id: 'minh-tran',
      name: 'Minh Trần',
      initials: 'MT',
      subject: 'Dashboard Admin Template',
      messages: const [
        PreviewMessage(
          'Cảm ơn bạn, mình đã xem qua bản demo.',
          'Hôm qua',
          isMine: true,
        ),
      ],
    ),
    PreviewConversation(
      id: 'linhdao',
      name: 'Linh Đào',
      initials: 'LĐ',
      subject: 'Trao đổi về thiết kế UI/UX',
      messages: const [
        PreviewMessage(
          'Chào bạn! Bạn đang cần thiết kế cho sản phẩm nào?',
          'Hôm qua',
        ),
      ],
    ),
  ];

  final notifications = const <PreviewNotification>[
    PreviewNotification(
      title: 'Tin nhắn từ DevStudio',
      detail: 'Bạn có tin nhắn mới trong một hội thoại.',
      time: '10:42',
      conversationId: 'devstudio',
    ),
    PreviewNotification(
      title: 'Tin nhắn từ Linh Nguyễn',
      detail: 'Bạn có tin nhắn mới trong một hội thoại.',
      time: '09:15',
      conversationId: 'linh-nguyen',
    ),
    PreviewNotification(
      title: 'Chào mừng đến với Prova',
      detail: 'Khám phá sản phẩm số và tìm công việc phù hợp với bạn.',
      time: 'Hôm qua',
    ),
  ];

  final _readNotifications = <PreviewNotification>{};

  /// True when the data comes from the Gateway.
  bool get remote => false;

  /// Voice/video calls; only a real backend has them.
  CallController? get calls => null;

  List<PreviewConversation> get conversations => List.unmodifiable(
    _conversations.where((c) => c._messages.isNotEmpty && !c._archived),
  );

  /// T18: conversations moved out of the inbox.
  List<PreviewConversation> get archivedConversations => List.unmodifiable(
    _conversations.where((c) => c._messages.isNotEmpty && c._archived),
  );

  /// Reloads lists from the server; nothing to do in the demo.
  Future<void> refresh() async {}

  /// Loads a thread's messages; the demo already holds them.
  Future<void> loadMessages(PreviewConversation conversation) async {}

  /// A conversation that may not be in the loaded list yet.
  Future<PreviewConversation?> fetchConversation(String id) async =>
      conversation(id);

  void setArchived(PreviewConversation conversation, bool archived) {
    if (conversation._archived == archived) return;
    conversation._archived = archived;
    notifyListeners();
  }

  Iterable<PreviewConversation> get _threads => _conversations;

  /// Shows a block just made or lifted in every thread with [accountId].
  Future<void> applyBlock(String accountId, {required bool blocked}) async {
    for (final c in _threads.where((c) => c.safetyId == accountId)) {
      c
        .._blockedByMe = blocked
        .._canMessage = !blocked;
    }
    notifyListeners();
  }

  /// The server refused a message: this thread is closed.
  void markUnreachable(PreviewConversation conversation) {
    conversation._canMessage = false;
    notifyListeners();
  }

  /// People to start a chat with; the demo has no directory.
  Future<List<ChatPerson>> searchPeople(String query) async => const [];

  /// Opens (or creates) the chat with [peerId], or about an order / job /
  /// contract / asset; returns its id. The demo has no server threads.
  Future<String?> openWith({String? peerId, String? kind, String? id}) async =>
      null;
  int get unreadNotifications =>
      notifications.length - _readNotifications.length;

  int get unreadMessages => _conversations.fold(
    0,
    (total, conversation) => total + conversation.unreadCount,
  );

  PreviewConversation? conversation(String? id) {
    for (final conversation in _conversations) {
      if (conversation.id == id) return conversation;
    }
    return null;
  }

  /// Opens a local thread. Draft conversations appear in the inbox on send.
  PreviewConversation openConversation({
    required String id,
    required String name,
    required String subject,
  }) {
    final existing = conversation(id);
    if (existing != null) return existing;

    final thread = PreviewConversation(
      id: id,
      name: name,
      initials: initialsOf(name),
      subject: subject,
      messages: const [],
    );
    _conversations.add(thread);
    return thread;
  }

  bool isRead(PreviewNotification notification) =>
      _readNotifications.contains(notification);

  void markNotificationRead(PreviewNotification notification) {
    if (_readNotifications.add(notification)) notifyListeners();
  }

  void markAllNotificationsRead() {
    if (unreadNotifications == 0) return;
    _readNotifications.addAll(notifications);
    notifyListeners();
  }

  void markConversationRead(PreviewConversation conversation) {
    final wasUnread = conversation._unreadCount > 0;
    final previousReadCount = _readNotifications.length;
    conversation._unreadCount = 0;
    _readNotifications.addAll(
      notifications.where(
        (notification) => notification.conversationId == conversation.id,
      ),
    );
    if (wasUnread || _readNotifications.length != previousReadCount) {
      notifyListeners();
    }
  }

  /// Sends and fails loudly, for screens that report the error.
  Future<void> send(PreviewConversation conversation, String text) async =>
      sendMessage(conversation, text);

  void sendMessage(PreviewConversation conversation, String text) {
    conversation._messages.add(PreviewMessage(text, 'Vừa xong', isMine: true));
    _conversations.remove(conversation);
    _conversations.insert(0, conversation);
    notifyListeners();
  }
}
