part of 'inbox_preview.dart';

Map<String, Object?> _m(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
List<Map<String, Object?>> _l(Object? v) => [
  if (v is List)
    for (final e in v) _m(e),
];
String _str(Object? v) => v is String ? v : '';
int _int(Object? v) => v is num ? v.toInt() : 0;

/// `10:42` today, otherwise the date.
String _clock(String iso) {
  final t = DateTime.tryParse(iso)?.toLocal();
  if (t == null) return '';
  final now = DateTime.now();
  return t.year == now.year && t.month == now.month && t.day == now.day
      ? '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}'
      : formatDate(t);
}

Map<String, String> get _contextLabels => {
  'order': tr('Trao đổi về đơn hàng', 'About an order'),
  'job': tr('Trao đổi về job', 'About a job'),
  'contract': tr('Trao đổi về hợp đồng', 'About a contract'),
  'asset': tr('Trao đổi về tài sản', 'About an asset'),
};

String _uuid() {
  final r = Random.secure();
  final b = List<int>.generate(16, (_) => r.nextInt(256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  final h = b.map((x) => x.toRadixString(16).padLeft(2, '0')).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
}

typedef Dial = Future<WebSocket> Function(String url, List<String> protocols);

/// notification-service through the Gateway (P6): chat REST, notifications
/// REST and the `/api/v1/ws` socket. Every push, and every reconnect, just
/// reloads over REST, as web does; a 30 s poll covers a socket that is down.
/// Calls ride the same socket (`chat.call.*`) into [calls].
class ApiInbox extends InboxPreview {
  ApiInbox(this._api, {bool? live, Dial? dial, CallLinkFactory? link})
    : live = live ?? realtime,
      _dial = dial ?? ((url, p) => WebSocket.connect(url, protocols: p)) {
    calls = CallController(_api, link ?? WebRtcLink.new);
  }

  /// `main()` turns the socket and poll on; widget tests leave them off.
  static bool realtime = false;

  final ApiClient _api;
  final bool live;
  final Dial _dial;

  @override
  late final CallController calls;

  var _inbox = <PreviewConversation>[];
  var _archive = <PreviewConversation>[];
  final _loaded = <String>{};
  var _items = <PreviewNotification>[];
  final _readIds = <String>{};
  int _unread = 0;
  bool _started = false, _disposed = false;
  WebSocket? _ws;
  Timer? _retry, _poll;
  int _attempt = 0;
  String? _token;

  SessionTokens get _tokens => _api.tokens;

  @override
  bool get remote => true;

  @override
  void addListener(VoidCallback listener) {
    super.addListener(listener);
    if (_started) return;
    _started = true;
    unawaited(refresh());
    if (live) {
      _connect();
      _poll = Timer.periodic(const Duration(seconds: 30), (_) => refresh());
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _retry?.cancel();
    _poll?.cancel();
    _ws?.close(1000);
    calls.dispose();
    super.dispose();
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  // --- socket

  void _connect() {
    if (_disposed) return;
    final token = _tokens.accessToken;
    if (token == null) return _later();
    final url = '${_api.origin.replaceFirst(RegExp('^http'), 'ws')}/api/v1/ws';
    _dial(url, ['prova.v1', 'bearer.$token']).then((ws) {
      if (_disposed) return ws.close(1000);
      _ws = ws;
      if (_attempt > 0) unawaited(refresh()); // catch up on what was missed
      ws.listen(
        _onPush,
        onDone: () async {
          _ws = null;
          // 4001: token expired. A failed refresh ends the session; the
          // retry then waits for the next sign-in (no token, no dial).
          if (ws.closeCode == 4001) await _tokens.refresh();
          _later();
        },
        onError: (Object _) {},
        cancelOnError: false,
      );
    }, onError: (Object _) => _later());
  }

  void _later() {
    if (_disposed) return;
    final wait = Duration(seconds: min(30, 1 << min(_attempt, 5)));
    _attempt++;
    _retry?.cancel();
    _retry = Timer(wait, _connect);
  }

  void _onPush(Object? raw) {
    _attempt = 0;
    var msg = const <String, Object?>{};
    try {
      msg = _m(jsonDecode('$raw'));
    } on FormatException {
      // not JSON: a notification push
    }
    final type = _str(msg['type']);
    if (type == 'board.changed') return;
    if (type == 'chat.changed') {
      final id = _str(msg['conversation_id']);
      unawaited(refresh());
      if (conversation(id) case final c? when _loaded.contains(id)) {
        unawaited(loadMessages(c));
      }
      return;
    }
    if (type.startsWith('chat.call.')) return calls.handle(msg);
    if (type.startsWith('chat.')) return; // typing
    unawaited(refresh());
  }

  // --- reads

  PreviewConversation _thread(Map<String, Object?> j) {
    final id = _str(j['id']);
    final peer = _m(j['peer']);
    final name = _str(peer['name']).isEmpty
        ? _str(peer['username'])
        : _str(peer['name']);
    final c =
        conversation(id) ??
        PreviewConversation(
          id: id,
          name: name.isEmpty ? tr('Người dùng Prova', 'Prova user') : name,
          initials: name.isEmpty ? 'P' : initialsOf(name),
          subject:
              _contextLabels[_str(_m(j['last_context'])['kind'])] ??
              tr('Tin nhắn trực tiếp', 'Direct message'),
          isOnline: peer['online'] == true,
          peerId: _str(peer['id']),
          messages: const [],
        );
    c
      .._unreadCount = _int(j['unread'])
      .._peerRead = _int(j['peer_read'])
      .._archived = j['archived'] == true
      .._blockedByMe = j['blocked_by_me'] == true
      .._canMessage = j['can_message'] != false;
    if (!_loaded.contains(id)) {
      c._messages
        ..clear()
        ..add(
          PreviewMessage(
            _str(j['last_message']).isEmpty
                ? tr('Chưa có tin nhắn', 'No messages yet')
                : _str(j['last_message']),
            _clock(_str(j['updated_at'])),
          ),
        );
    }
    return c;
  }

  @override
  Future<void> refresh() async {
    if (_tokens.accessToken == null) {
      // Signed out: forget the last account's data.
      if (_token != null) {
        _token = null;
        unawaited(calls.hangUp());
        _inbox = [];
        _archive = [];
        _items = [];
        _unread = 0;
        _loaded.clear();
        _changed();
      }
      return;
    }
    _token = _tokens.accessToken;
    try {
      final lists = await Future.wait([
        _api.get('/chat/conversations', decode: _l),
        _api.get(
          '/chat/conversations',
          query: {'archived': 'true'},
          decode: _l,
        ),
        _api.get('/me/notifications', query: {'limit': 30}, decode: (d) => d),
      ]);
      _inbox = [
        for (final j in lists[0] as List<Map<String, Object?>>) _thread(j),
      ];
      _archive = [
        for (final j in lists[1] as List<Map<String, Object?>>) _thread(j),
      ];
      final page = _m(lists[2]);
      _unread = _int(page['unread_count']);
      _readIds.clear();
      _items = [
        for (final n in _l(page['items']))
          () {
            final data = {
              for (final e in _m(n['data']).entries) e.key: '${e.value ?? ''}',
            };
            final kind = _str(n['kind']);
            if (n['read_at'] != null) _readIds.add(_str(n['id']));
            final cid = data['conversation_id'] ?? '';
            return PreviewNotification(
              id: _str(n['id']),
              title: notificationText(kind, data),
              detail: '',
              time: _clock(_str(n['created_at'])),
              conversationId: cid.isEmpty ? null : cid,
              route: notificationRoute(kind, data),
            );
          }(),
      ];
      _changed();
    } on Object catch (_) {
      // Keep what is on screen; the next push or poll tries again.
    }
  }

  @override
  List<PreviewConversation> get conversations => List.unmodifiable(_inbox);

  @override
  List<PreviewConversation> get archivedConversations =>
      List.unmodifiable(_archive);

  @override
  List<PreviewNotification> get notifications => List.unmodifiable(_items);

  @override
  int get unreadNotifications => _unread;

  @override
  int get unreadMessages => _inbox.fold(0, (t, c) => t + c.unreadCount);

  @override
  PreviewConversation? conversation(String? id) {
    for (final c in [..._inbox, ..._archive]) {
      if (c.id == id) return c;
    }
    return null;
  }

  @override
  Future<PreviewConversation?> fetchConversation(String id) async {
    if (conversation(id) case final c?) return c;
    try {
      final c = _thread(
        await _api.get(
          '/chat/conversations/${Uri.encodeComponent(id)}',
          decode: _m,
        ),
      );
      (c.archived ? _archive : _inbox).insert(0, c);
      _changed();
      return c;
    } on Object catch (_) {
      return null;
    }
  }

  @override
  Future<void> loadMessages(PreviewConversation conversation) async {
    final c = conversation;
    final path = '/chat/conversations/${Uri.encodeComponent(c.id)}';
    final rows = await _api.get(
      '$path/messages',
      query: {'before': 0},
      decode: _l,
    );
    if (!_loaded.contains(c.id)) {
      // The subject is the thread's latest context (order, job…), if any.
      final contexts = await _api
          .get('$path/contexts', decode: _l)
          .catchError((Object _) => <Map<String, Object?>>[]);
      final title = contexts.isEmpty ? '' : _str(contexts.first['title']);
      if (title.isNotEmpty) c.subject = title;
    }
    rows.sort((a, b) => _int(a['sequence']).compareTo(_int(b['sequence'])));
    c._messages
      ..clear()
      ..addAll([
        for (final r in rows)
          PreviewMessage(
            r['call'] != null
                ? tr('Cuộc gọi', 'Calls')
                : _str(r['body']).isEmpty && r['attachment'] != null
                ? tr('Đã gửi một tệp', 'Sent a file')
                : _str(r['body']),
            _clock(_str(r['created_at'])),
            id: _str(r['id']),
            isMine: _str(r['sender_id']) != c.peerId,
            sequence: _int(r['sequence']),
            attachment: switch (r['attachment']) {
              final Map<Object?, Object?> a => '${a['file_name'] ?? ''}',
              _ => null,
            },
          ),
      ]);
    _loaded.add(c.id);
    _changed();
  }

  // --- writes

  @override
  bool isRead(PreviewNotification notification) =>
      _readIds.contains(notification.id);

  @override
  void markNotificationRead(PreviewNotification notification) {
    final n = notification;
    if (!_readIds.add(n.id)) return;
    _unread = max(0, _unread - 1);
    _changed();
    unawaited(
      _api
          .post(
            '/me/notifications/${Uri.encodeComponent(n.id)}/read',
            decode: (_) {},
          )
          .catchError((Object _) {}),
    );
  }

  @override
  void markAllNotificationsRead() {
    if (_unread == 0) return;
    _readIds.addAll(_items.map((n) => n.id));
    _unread = 0;
    _changed();
    unawaited(
      _api
          .post('/me/notifications/read-all', decode: (_) {})
          .catchError((Object _) {}),
    );
  }

  @override
  void markConversationRead(PreviewConversation conversation) {
    final c = conversation;
    final last = c._messages.fold(0, (m, x) => max(m, x.sequence));
    if (c._unreadCount > 0) {
      c._unreadCount = 0;
      _changed();
    }
    if (last == 0) return;
    unawaited(
      _api
          .post(
            '/chat/conversations/${Uri.encodeComponent(c.id)}/read',
            body: {'sequence': last},
            decode: (_) {},
          )
          .catchError((Object _) {}),
    );
  }

  @override
  void sendMessage(PreviewConversation conversation, String text) =>
      unawaited(send(conversation, text).catchError((Object _) {}));

  @override
  Future<void> send(PreviewConversation conversation, String text) async {
    final c = conversation;
    final draft = PreviewMessage(text, tr('Đang gửi', 'Sending'), isMine: true);
    c._messages.add(draft);
    _changed();
    try {
      await _api.post(
        '/chat/conversations/${Uri.encodeComponent(c.id)}/messages',
        body: {'body': text, 'client_id': _uuid()},
        decode: (_) {},
      );
    } on Object {
      c._messages.remove(draft);
      _changed();
      rethrow;
    }
    await loadMessages(c);
  }

  @override
  Iterable<PreviewConversation> get _threads => [..._inbox, ..._archive];

  @override
  Future<void> applyBlock(String accountId, {required bool blocked}) async {
    final threads = _threads.where((c) => c.safetyId == accountId).toList();
    for (final c in threads) {
      c
        .._blockedByMe = blocked
        .._canMessage = !blocked;
    }
    _changed();
    if (blocked) return;
    // The other person may have blocked too: only the server knows.
    for (final c in threads) {
      try {
        _thread(
          await _api.get(
            '/chat/conversations/${Uri.encodeComponent(c.id)}',
            decode: _m,
          ),
        );
      } on Object catch (_) {
        // A refused send closes the thread later.
      }
    }
    _changed();
  }

  @override
  void setArchived(PreviewConversation conversation, bool archived) {
    final c = conversation;
    if (c._archived == archived) return;
    c._archived = archived;
    (archived ? _inbox : _archive).remove(c);
    (archived ? _archive : _inbox).insert(0, c);
    _changed();
    unawaited(
      _api
          .post(
            '/chat/conversations/${Uri.encodeComponent(c.id)}/archive',
            body: {'archived': archived},
            decode: (_) {},
          )
          .catchError((Object _) {}),
    );
  }

  @override
  Future<List<ChatPerson>> searchPeople(String query) async {
    final q = query.trim().replaceFirst(RegExp('^@'), '');
    if (q.length < 2) return const [];
    return _api.get(
      '/chat/users',
      query: {'q': q},
      decode: (d) => [
        for (final u in _l(d))
          (
            id: _str(u['id']),
            name: _str(u['name']),
            username: _str(u['username']),
          ),
      ],
    );
  }

  @override
  Future<String?> openWith({String? peerId, String? kind, String? id}) async {
    final opened = await _api.post(
      '/chat/conversations',
      body: {
        if (peerId != null) 'peer_id': peerId,
        if (kind != null && id != null) 'context': {'kind': kind, 'id': id},
      },
      decode: (d) => _str(_m(d)['id']),
    );
    await fetchConversation(opened);
    return opened;
  }
}
