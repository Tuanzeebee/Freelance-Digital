import 'package:flutter/foundation.dart';

class PreviewMessage {
  const PreviewMessage(this.text, this.time, {this.isMine = false});

  final String text;
  final String time;
  final bool isMine;
}

class PreviewConversation {
  PreviewConversation({
    required this.id,
    required this.name,
    required this.initials,
    required this.subject,
    required List<PreviewMessage> messages,
    int unreadCount = 0,
    this.isOnline = false,
  }) : _messages = List.of(messages),
       _unreadCount = unreadCount;

  final String id;
  final String name;
  final String initials;
  final String subject;
  final bool isOnline;
  final List<PreviewMessage> _messages;
  int _unreadCount;

  List<PreviewMessage> get messages => List.unmodifiable(_messages);
  PreviewMessage get latest => _messages.last;
  int get unreadCount => _unreadCount;
}

class PreviewNotification {
  const PreviewNotification({
    required this.title,
    required this.detail,
    required this.time,
    this.conversationId,
  });

  final String title;
  final String detail;
  final String time;
  final String? conversationId;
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

  List<PreviewConversation> get conversations => List.unmodifiable(
    _conversations.where((conversation) => conversation._messages.isNotEmpty),
  );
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

    final initials = name
        .split(RegExp(r'\s+'))
        .where((word) => word.isNotEmpty)
        .take(2)
        .map((word) => String.fromCharCode(word.runes.first))
        .join()
        .toUpperCase();
    final thread = PreviewConversation(
      id: id,
      name: name,
      initials: initials,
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

  void sendMessage(PreviewConversation conversation, String text) {
    conversation._messages.add(PreviewMessage(text, 'Vừa xong', isMine: true));
    _conversations.remove(conversation);
    _conversations.insert(0, conversation);
    notifyListeners();
  }
}
