import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import 'call_controller.dart';

/// [CallLink] over `flutter_webrtc`. ICE does not trickle (ADR-034): wait for
/// candidates, at most 2.5 s, then hand over one complete SDP.
class WebRtcLink implements CallLink {
  WebRtcLink(
    this._servers, {
    required this.onConnected,
    required this.onFailed,
    required this.onChanged,
  });

  static const _gatherFor = Duration(milliseconds: 2500);

  final List<Map<String, Object?>> _servers;
  final VoidCallback onConnected, onFailed, onChanged;

  RTCPeerConnection? _pc;
  MediaStream? _local;
  final _localView = RTCVideoRenderer(), _remoteView = RTCVideoRenderer();
  bool _closed = false;

  Future<RTCPeerConnection> _connect(CallMedia media) async {
    await Future.wait([_localView.initialize(), _remoteView.initialize()]);
    try {
      _local = await navigator.mediaDevices.getUserMedia({
        'audio': true,
        'video': media == CallMedia.video ? {'facingMode': 'user'} : false,
      });
    } on Object {
      throw const CallMediaError();
    }
    final pc = _pc = await createPeerConnection({'iceServers': _servers});
    for (final track in _local!.getTracks()) {
      await pc.addTrack(track, _local!);
    }
    pc
      ..onTrack = (event) {
        if (event.streams.isEmpty) return;
        _remoteView.srcObject = event.streams.first;
        onChanged();
      }
      ..onConnectionState = (state) {
        if (_closed) return;
        if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
          onConnected();
        } else if (state ==
            RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
          onFailed();
        }
      };
    if (media == CallMedia.video) _localView.srcObject = _local;
    onChanged();
    return pc;
  }

  Future<String> _complete(RTCPeerConnection pc) async {
    if (pc.iceGatheringState !=
        RTCIceGatheringState.RTCIceGatheringStateComplete) {
      final done = Completer<void>();
      pc.onIceGatheringState = (state) {
        if (state == RTCIceGatheringState.RTCIceGatheringStateComplete &&
            !done.isCompleted) {
          done.complete();
        }
      };
      await done.future.timeout(_gatherFor, onTimeout: () {});
    }
    return (await pc.getLocalDescription())?.sdp ?? '';
  }

  @override
  Future<String> offer(CallMedia media) async {
    final pc = await _connect(media);
    await pc.setLocalDescription(await pc.createOffer());
    return _complete(pc);
  }

  @override
  Future<String> answer(CallMedia media, String offer) async {
    final pc = await _connect(media);
    await pc.setRemoteDescription(RTCSessionDescription(offer, 'offer'));
    await pc.setLocalDescription(await pc.createAnswer());
    return _complete(pc);
  }

  @override
  Future<void> accept(String answer) async =>
      _pc?.setRemoteDescription(RTCSessionDescription(answer, 'answer'));

  @override
  void setMuted(bool muted) {
    for (final t in _local?.getAudioTracks() ?? <MediaStreamTrack>[]) {
      t.enabled = !muted;
    }
  }

  @override
  void setCameraOff(bool off) {
    for (final t in _local?.getVideoTracks() ?? <MediaStreamTrack>[]) {
      t.enabled = !off;
    }
  }

  @override
  Future<void> setSpeaker(bool on) => Helper.setSpeakerphoneOn(on);

  @override
  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    for (final t in _local?.getTracks() ?? <MediaStreamTrack>[]) {
      await t.stop();
    }
    await _local?.dispose();
    await _pc?.close();
    _localView.srcObject = null;
    _remoteView.srcObject = null;
    await _localView.dispose();
    await _remoteView.dispose();
  }

  @override
  Widget view({required bool local}) => RTCVideoView(
    local ? _localView : _remoteView,
    mirror: local,
    objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
  );
}
