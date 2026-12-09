import 'dart:async';

import 'package:flutter/widgets.dart';

import '../../../core/network/api_client.dart';
import '../../../core/config/app_prefs.dart';

enum CallMedia { audio, video }

enum CallPhase { idle, outgoing, incoming, connecting, active, ended }

enum CallEnd { ended, declined, missed, failed, busy, noMedia, unavailable }

/// The mic or camera could not be opened (permission denied, no device).
class CallMediaError implements Exception {
  const CallMediaError();
}

/// One peer connection with its local media: the WebRTC half of a call, so
/// [CallController] (signalling, state) can be tested without a device.
abstract class CallLink {
  /// Opens the mic (and camera) and returns a complete offer SDP.
  Future<String> offer(CallMedia media);

  /// Opens the mic (and camera), takes the caller's offer, returns the answer SDP.
  Future<String> answer(CallMedia media, String offer);

  /// Caller: applies the callee's answer.
  Future<void> accept(String answer);

  void setMuted(bool muted);
  void setCameraOff(bool off);
  Future<void> setSpeaker(bool on);
  Future<void> close();

  /// The local or remote video; empty for a voice call.
  Widget view({required bool local});
}

typedef CallLinkFactory =
    CallLink Function(
      List<Map<String, Object?>> iceServers, {
      required VoidCallback onConnected,
      required VoidCallback onFailed,
      required VoidCallback onChanged,
    });

/// 1:1 voice/video calls (ADR-034), as web `lib/call.ts`: media goes phone to
/// peer over WebRTC (TURN when there is no direct path); the server relays
/// the offer/answer over REST + the socket (`chat.call.*`) and keeps the
/// record. One call at a time.
class CallController extends ChangeNotifier {
  CallController(this._api, this._link) {
    current.value = this;
  }

  /// The app's controller (the signed-in inbox's); the call layer shows it.
  static final current = ValueNotifier<CallController?>(null);

  static const ringFor = Duration(seconds: 45);
  static const showEndFor = Duration(seconds: 3);

  final ApiClient _api;
  final CallLinkFactory _link;

  CallPhase phase = CallPhase.idle;
  CallMedia media = CallMedia.audio;
  CallEnd? endReason;
  String? callId, conversationId, peerName;
  bool muted = false, cameraOff = false, speaker = false;
  DateTime? startedAt;

  CallLink? link;
  String? _offer;
  Timer? _ring, _clear;
  bool _disposed = false;

  bool get busy => phase != CallPhase.idle && phase != CallPhase.ended;

  void _set(void Function() change) {
    change();
    if (!_disposed) notifyListeners();
  }

  String _path(String conversation) =>
      '/chat/conversations/${Uri.encodeComponent(conversation)}/calls';

  Future<CallLink> _open() async {
    final servers = await _api.get(
      '/chat/calls/ice-servers',
      decode: (d) => [
        if (d is Map && d['ice_servers'] is List)
          for (final s in d['ice_servers'] as List)
            if (s is Map) s.cast<String, Object?>(),
      ],
    );
    return link = _link(
      servers,
      onConnected: () {
        if (phase == CallPhase.connecting || phase == CallPhase.outgoing) {
          _set(() {
            phase = CallPhase.active;
            startedAt = DateTime.now();
          });
        }
      },
      onFailed: () => unawaited(hangUp(CallEnd.failed)),
      onChanged: () => _set(() {}),
    );
  }

  void _finish(CallEnd reason) {
    _ring?.cancel();
    _clear?.cancel();
    final old = link;
    link = null;
    unawaited(old?.close());
    _set(() {
      phase = CallPhase.ended;
      endReason = reason;
      _offer = null;
    });
    _clear = Timer(showEndFor, () {
      if (phase == CallPhase.ended) _set(() => phase = CallPhase.idle);
    });
  }

  void _reset(CallPhase next) {
    _clear?.cancel();
    phase = next;
    endReason = null;
    callId = conversationId = peerName = _offer = null;
    muted = cameraOff = false;
    startedAt = null;
  }

  void _endOnServer(String conversation, String call) => unawaited(
    _api
        .post('${_path(conversation)}/$call/end', decode: (_) {})
        .catchError((Object _) {}),
  );

  /// Calls the peer of [conversation].
  Future<void> start(String conversation, String peer, CallMedia kind) async {
    if (busy) return;
    _set(() {
      _reset(CallPhase.outgoing);
      conversationId = conversation;
      peerName = peer;
      media = kind;
      speaker = kind == CallMedia.video;
    });
    try {
      final l = await _open();
      final sdp = await l.offer(kind);
      if (phase != CallPhase.outgoing || link != l) return; // hung up meanwhile
      await l.setSpeaker(speaker);
      final id = await _api.post(
        _path(conversation),
        body: {'media': kind.name, 'sdp': sdp},
        decode: (d) => d is Map ? '${d['id'] ?? ''}' : '',
      );
      if (phase != CallPhase.outgoing) return _endOnServer(conversation, id);
      callId = id;
      _ring = Timer(ringFor, () => unawaited(hangUp(CallEnd.missed)));
    } on CallMediaError {
      _finish(CallEnd.noMedia);
    } on Object {
      if (busy) _finish(CallEnd.unavailable);
    }
  }

  /// Feeds a live `chat.call.*` socket frame in.
  void handle(Map<String, Object?> frame) {
    final type = frame['type'];
    final d = frame['data'] is Map
        ? (frame['data'] as Map).cast<String, Object?>()
        : const <String, Object?>{};
    final id = d['call_id'];
    final conversation = frame['conversation_id'];
    if (id is! String || conversation is! String) return;
    if (type == 'chat.call.invite') {
      if (busy) return _endOnServer(conversation, id); // caller sees "declined"
      final sdp = d['sdp'];
      final kind = CallMedia.values.asNameMap()[d['media']];
      if (sdp is! String || kind == null) return;
      final caller = d['caller'] is Map ? d['caller'] as Map : const {};
      _set(() {
        _reset(CallPhase.incoming);
        callId = id;
        conversationId = conversation;
        media = kind;
        speaker = kind == CallMedia.video;
        _offer = sdp;
        final name = '${caller['name'] ?? ''}'.trim();
        peerName = name.isEmpty ? tr('Người dùng Prova', 'Prova user') : name;
      });
      _ring = Timer(ringFor, () {
        if (phase == CallPhase.incoming && callId == id) {
          _finish(CallEnd.missed);
        }
      });
      return;
    }
    if (id != callId) return;
    final sdp = d['sdp'];
    if (type == 'chat.call.answer' &&
        phase == CallPhase.outgoing &&
        sdp is String &&
        link != null) {
      _ring?.cancel();
      _set(() => phase = CallPhase.connecting);
      link!.accept(sdp).catchError((Object _) => hangUp(CallEnd.failed));
    } else if (type == 'chat.call.end' && busy) {
      _finish(switch (d['status']) {
        'declined' => CallEnd.declined,
        'missed' => CallEnd.missed,
        _ => CallEnd.ended,
      });
    }
  }

  /// Callee: picks up the ringing call.
  Future<void> accept() async {
    final (id, conversation, offer) = (callId, conversationId, _offer);
    if (phase != CallPhase.incoming ||
        id == null ||
        conversation == null ||
        offer == null) {
      return;
    }
    _ring?.cancel();
    _set(() => phase = CallPhase.connecting);
    try {
      final l = await _open();
      final sdp = await l.answer(media, offer);
      if (phase != CallPhase.connecting || link != l) return;
      await l.setSpeaker(speaker);
      await _api.post(
        '${_path(conversation)}/$id/answer',
        body: {'sdp': sdp},
        decode: (_) {},
      );
    } on CallMediaError {
      await hangUp(CallEnd.noMedia);
    } on Object {
      await hangUp(CallEnd.failed);
    }
  }

  /// Hangs up, cancels a ringing call or declines an incoming one.
  Future<void> hangUp([CallEnd reason = CallEnd.ended]) async {
    if (!busy) return;
    final (id, conversation) = (callId, conversationId);
    _finish(
      phase == CallPhase.incoming && reason == CallEnd.ended
          ? CallEnd.declined
          : reason,
    );
    if (id != null && conversation != null) _endOnServer(conversation, id);
  }

  void toggleMute() => _set(() => link?.setMuted(muted = !muted));

  void toggleCamera() => _set(() => link?.setCameraOff(cameraOff = !cameraOff));

  void toggleSpeaker() {
    _set(() => speaker = !speaker);
    unawaited(link?.setSpeaker(speaker));
  }

  @override
  void dispose() {
    _disposed = true;
    _ring?.cancel();
    _clear?.cancel();
    unawaited(link?.close());
    if (current.value == this) current.value = null;
    super.dispose();
  }
}

/// Status line under the peer's name.
String callStatus(CallController c) => switch (c.phase) {
  CallPhase.outgoing => tr('Đang gọi…', 'Calling…'),
  CallPhase.incoming =>
    c.media == CallMedia.video
        ? tr('Cuộc gọi video đến', 'Incoming video call')
        : tr('Cuộc gọi thoại đến', 'Incoming voice call'),
  CallPhase.connecting => tr('Đang kết nối…', 'Connecting…'),
  CallPhase.active => tr('Đang trong cuộc gọi', 'In call'),
  CallPhase.idle => '',
  CallPhase.ended => switch (c.endReason) {
    CallEnd.declined => tr('Cuộc gọi bị từ chối', 'Call declined'),
    CallEnd.missed => tr('Không có người trả lời', 'No answer'),
    CallEnd.failed => tr(
      'Không kết nối được cuộc gọi',
      'Could not connect the call',
    ),
    CallEnd.busy => tr('Người nhận đang bận', 'The other person is busy'),
    CallEnd.noMedia => tr(
      'Chưa cấp quyền micro hoặc camera',
      'Microphone or camera permission not granted',
    ),
    CallEnd.unavailable => tr(
      'Chưa gọi được lúc này, hãy thử lại',
      'Cannot call right now, try again',
    ),
    _ => tr('Cuộc gọi đã kết thúc', 'Call ended'),
  },
};
