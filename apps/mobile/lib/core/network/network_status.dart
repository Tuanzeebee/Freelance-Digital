import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

/// True when the device reaches the network.
typedef NetworkProbe = Future<bool> Function();

/// Whether the device can reach Prova. It is checked at launch, when the app
/// returns to the foreground and when a request fails without an answer;
/// while offline it checks again every few seconds.
class NetworkStatus extends ChangeNotifier {
  NetworkStatus({
    NetworkProbe? probe,
    this.retryEvery = const Duration(seconds: 5),
  }) : probe = probe ?? _alwaysOnline;

  /// Off in tests unless a test turns it on; `main` turns it on.
  static bool enabled = false;

  NetworkProbe probe;
  final Duration retryEvery;
  bool _online = true;
  bool _checking = false;
  Timer? _retry;
  Future<bool>? _running;

  bool get offline => !_online;
  bool get checking => _checking;

  static Future<bool> _alwaysOnline() async => true;

  /// Opens a TCP connection to [origin]'s host: a DNS answer alone can come
  /// from a cache while the device has no route.
  static NetworkProbe socketProbe(String origin) {
    final uri = Uri.tryParse(origin);
    if (uri == null || uri.host.isEmpty) return _alwaysOnline;
    final port = uri.hasPort ? uri.port : (uri.scheme == 'http' ? 80 : 443);
    return () async {
      try {
        final socket = await Socket.connect(
          uri.host,
          port,
          timeout: const Duration(seconds: 5),
        );
        socket.destroy();
        return true;
      } on Object {
        return false;
      }
    };
  }

  Future<bool> check() =>
      _running ??= _check().whenComplete(() => _running = null);

  Future<bool> _check() async {
    _checking = true;
    notifyListeners();
    bool ok;
    try {
      ok = await probe();
    } on Object {
      ok = false;
    }
    _checking = false;
    _online = ok;
    _retry?.cancel();
    if (!ok) _retry = Timer(retryEvery, check);
    notifyListeners();
    return ok;
  }

  /// A request got no answer; find out whether the device is offline.
  void reportUnreachable() {
    if (enabled) unawaited(check());
  }

  @override
  void dispose() {
    _retry?.cancel();
    super.dispose();
  }
}

/// The app's one status, shared by the API clients and [NetworkGate].
final appNetwork = NetworkStatus();
