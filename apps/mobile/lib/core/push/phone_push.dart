import 'dart:async';
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/data/auth_controller.dart';
import '../../features/inbox/data/notification_text.dart';
import '../network/api_client.dart';
import '../config/app_prefs.dart';

/// Notifications in the Android tray (ADR-046). The server sends data-only
/// FCM messages `{id, kind, data}`; the phone words them with the same
/// [notificationText] as the inbox. While the app is on screen nothing is
/// shown: the socket already updates the inbox.

/// Firebase client values from `--dart-define`; null leaves push off.
FirebaseOptions? firebaseOptions() {
  const apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  const appId = String.fromEnvironment('FIREBASE_APP_ID');
  const sender = String.fromEnvironment('FIREBASE_SENDER_ID');
  const project = String.fromEnvironment('FIREBASE_PROJECT_ID');
  if ([apiKey, appId, sender, project].any((v) => v.isEmpty)) return null;
  return const FirebaseOptions(
    apiKey: apiKey,
    appId: appId,
    messagingSenderId: sender,
    projectId: project,
  );
}

/// What to show for one push: channel, text, the route a tap opens.
typedef PushView = ({String channel, String text, String? route});

/// Reads a push; null when it is not one of ours.
PushView? pushView(Map<String, Object?> message) {
  final kind = message['kind'];
  if (kind is! String || kind.isEmpty) return null;
  var data = const <String, String>{};
  try {
    final raw = jsonDecode('${message['data'] ?? '{}'}');
    if (raw is Map) {
      data = {for (final e in raw.entries) '${e.key}': '${e.value ?? ''}'};
    }
  } on FormatException {
    // the wording falls back to "Bạn có thông báo mới"
  }
  return (
    channel: kind.startsWith('chat.call')
        ? 'calls'
        : kind.startsWith('chat.')
        ? 'messages'
        : 'work',
    text: notificationText(kind, data),
    route: notificationRoute(kind, data),
  );
}

Map<String, String> get _channels => {
  'messages': tr('Tin nhắn', 'Messages'),
  'work': tr('Công việc & đơn hàng', 'Work & orders'),
  'calls': tr('Cuộc gọi', 'Calls'),
};

final _tray = FlutterLocalNotificationsPlugin();

Future<void> _initTray([void Function(String route)? open]) => _tray.initialize(
  settings: const InitializationSettings(
    android: AndroidInitializationSettings('@mipmap/ic_launcher'),
  ),
  onDidReceiveNotificationResponse: (r) {
    if (r.payload case final route? when route.isNotEmpty) open?.call(route);
  },
);

Future<void> _show(RemoteMessage message) async {
  final view = pushView(message.data);
  if (view == null) return;
  await _tray.show(
    id: (message.data['id'] ?? message.messageId ?? '').hashCode,
    title: 'Prova',
    body: view.text,
    payload: view.route,
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        view.channel,
        _channels[view.channel]!,
        importance: Importance.high,
        priority: Priority.high,
      ),
    ),
  );
}

/// Runs in a background isolate when a push arrives and the app is not on
/// screen (also after it was swiped away).
@pragma('vm:entry-point')
Future<void> onBackgroundPush(RemoteMessage message) async {
  final options = firebaseOptions();
  if (options == null) return;
  await Firebase.initializeApp(options: options);
  // A fresh isolate: read the chosen language before wording the push.
  try {
    await AppPrefs.load();
  } on Object {
    // unreadable storage keeps Vietnamese
  }
  await _initTray();
  await _show(message);
}

class PhonePush {
  PhonePush._(this._auth, this._router);

  final AuthController _auth;
  final GoRouter _router;
  bool _signedIn = false;
  StreamSubscription<String>? _refresh;

  /// Turns push on when Firebase and a backend are configured.
  static Future<void> start(AuthController auth, GoRouter router) async {
    final options = firebaseOptions();
    if (options == null || !auth.api.configured) return;
    try {
      await Firebase.initializeApp(options: options);
      FirebaseMessaging.onBackgroundMessage(onBackgroundPush);
      final push = PhonePush._(auth, router);
      await _initTray(push._open);
      final launch = await _tray.getNotificationAppLaunchDetails();
      if (launch?.notificationResponse?.payload case final route?
          when launch!.didNotificationLaunchApp && route.isNotEmpty) {
        WidgetsBinding.instance.addPostFrameCallback((_) => push._open(route));
      }
      auth.addListener(push._sync);
      push._sync();
    } on Object catch (e) {
      debugPrint('push off: $e');
    }
  }

  void _open(String route) => _router.push(route);

  /// Signed in: ask for permission and register the token. Signed out: drop
  /// the token, so FCM reports it dead and the server forgets it.
  void _sync() {
    final signedIn = _auth.session != null;
    if (signedIn == _signedIn) return;
    _signedIn = signedIn;
    unawaited(signedIn ? _register() : _unregister());
  }

  // The FCM registration-token API (getToken / onTokenRefresh / deleteToken)
  // is what the HTTP v1 `token` target the server uses expects; the newer
  // Installation-ID direct send is not adopted yet (ADR-046).
  // ignore_for_file: deprecated_member_use

  Future<void> _register() async {
    try {
      await _tray
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >()
          ?.requestNotificationsPermission();
      final messaging = FirebaseMessaging.instance;
      final token = await messaging.getToken();
      if (token != null) await _save(token);
      _refresh ??= messaging.onTokenRefresh.listen((t) => unawaited(_save(t)));
    } on Object catch (e) {
      debugPrint('push register: $e');
    }
  }

  Future<void> _save(String token) async {
    if (_auth.session == null) return;
    await ApiClient(origin: _auth.api.baseUrl, tokens: _auth).put(
      '/me/notifications/devices',
      body: {'token': token, 'platform': 'android'},
      decode: (_) {},
    );
  }

  Future<void> _unregister() async {
    await _refresh?.cancel();
    _refresh = null;
    try {
      await FirebaseMessaging.instance.deleteToken();
    } on Object catch (e) {
      debugPrint('push unregister: $e');
    }
  }
}
