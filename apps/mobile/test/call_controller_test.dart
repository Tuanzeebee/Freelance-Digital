import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/inbox/data/call_controller.dart';
import 'package:freelance_digital_mobile/features/inbox/presentation/call_layer.dart';

import 'support/api_fakes.dart';

class _FakeLink implements CallLink {
  _FakeLink(this.onConnected, {this.noMedia = false});

  final VoidCallback onConnected;
  final bool noMedia;
  String? accepted;
  bool closed = false, muted = false;

  @override
  Future<String> offer(CallMedia media) async {
    if (noMedia) throw const CallMediaError();
    return 'v=0 offer';
  }

  @override
  Future<String> answer(CallMedia media, String offer) async => 'v=0 answer';

  @override
  Future<void> accept(String answer) async => accepted = answer;

  @override
  void setMuted(bool muted) => this.muted = muted;

  @override
  void setCameraOff(bool off) {}

  @override
  Future<void> setSpeaker(bool on) async {}

  @override
  Future<void> close() async => closed = true;

  @override
  Widget view({required bool local}) => const SizedBox();
}

({CallController calls, FakeAdapter adapter, List<_FakeLink> links}) _setup({
  bool noMedia = false,
}) {
  final (api, adapter) = client(
    (r) => switch ((r.method, r.path)) {
      ('GET', '/chat/calls/ice-servers') => json(
        200,
        ok({
          'ice_servers': [
            {
              'urls': ['stun:x'],
            },
          ],
          'ttl_seconds': 600,
        }),
      ),
      ('POST', '/chat/conversations/c1/calls') => json(201, ok({'id': 'k1'})),
      _ => json(200, ok({})),
    },
    FakeTokens('t'),
  );
  final links = <_FakeLink>[];
  final calls = CallController(
    api,
    (servers, {required onConnected, required onFailed, required onChanged}) {
      expect(servers.single['urls'], ['stun:x']);
      final l = _FakeLink(onConnected, noMedia: noMedia);
      links.add(l);
      return l;
    },
  );
  return (calls: calls, adapter: adapter, links: links);
}

Map<String, Object?> _frame(String type, Map<String, Object?> data) => {
  'type': type,
  'conversation_id': 'c1',
  'from': 'p1',
  'data': data,
};

void main() {
  test('caller: offer, answer, connected, hang up', () async {
    final s = _setup();
    await s.calls.start('c1', 'Linh Đào', CallMedia.video);
    expect(s.calls.phase, CallPhase.outgoing);
    expect(s.calls.callId, 'k1');
    final sent = s.adapter.requests.firstWhere(
      (r) => r.path == '/chat/conversations/c1/calls',
    );
    expect(jsonDecode(jsonEncode(sent.data)), {
      'media': 'video',
      'sdp': 'v=0 offer',
    });

    s.calls.handle(
      _frame('chat.call.answer', {'call_id': 'k1', 'sdp': 'v=0 answer'}),
    );
    expect(s.calls.phase, CallPhase.connecting);
    await Future<void>.delayed(Duration.zero);
    expect(s.links.single.accepted, 'v=0 answer');
    s.links.single.onConnected();
    expect(s.calls.phase, CallPhase.active);

    s.calls.toggleMute();
    expect(s.links.single.muted, isTrue);

    await s.calls.hangUp();
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(s.calls.phase, CallPhase.ended);
    expect(s.links.single.closed, isTrue);
    expect(
      s.adapter.requests.map((r) => r.path),
      contains('/chat/conversations/c1/calls/k1/end'),
    );
    s.calls.dispose();
  });

  test('callee: invite rings, accept posts the answer', () async {
    final s = _setup();
    s.calls.handle(
      _frame('chat.call.invite', {
        'call_id': 'k9',
        'media': 'audio',
        'sdp': 'v=0 offer',
        'caller': {'name': 'Minh'},
      }),
    );
    expect(s.calls.phase, CallPhase.incoming);
    expect(s.calls.peerName, 'Minh');
    await s.calls.accept();
    final answer = s.adapter.requests.firstWhere(
      (r) => r.path == '/chat/conversations/c1/calls/k9/answer',
    );
    expect(jsonDecode(jsonEncode(answer.data)), {'sdp': 'v=0 answer'});
    expect(s.calls.phase, CallPhase.connecting);
    s.calls.handle(
      _frame('chat.call.end', {'call_id': 'k9', 'status': 'ended'}),
    );
    expect(s.calls.endReason, CallEnd.ended);
    s.calls.dispose();
  });

  test('a second invite while busy is declined on the server', () async {
    final s = _setup();
    await s.calls.start('c1', 'Linh', CallMedia.audio);
    s.calls.handle(
      _frame('chat.call.invite', {
        'call_id': 'k2',
        'media': 'audio',
        'sdp': 'v=0',
      }),
    );
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(s.calls.callId, 'k1');
    expect(
      s.adapter.requests.map((r) => r.path),
      contains('/chat/conversations/c1/calls/k2/end'),
    );
    s.calls.dispose();
  });

  test('declining an incoming call reports declined', () async {
    final s = _setup();
    s.calls.handle(
      _frame('chat.call.invite', {
        'call_id': 'k3',
        'media': 'video',
        'sdp': 'v=0',
      }),
    );
    await s.calls.hangUp();
    expect(s.calls.endReason, CallEnd.declined);
    s.calls.dispose();
  });

  test('no mic permission ends the call without ringing the peer', () async {
    final s = _setup(noMedia: true);
    await s.calls.start('c1', 'Linh', CallMedia.audio);
    expect(s.calls.endReason, CallEnd.noMedia);
    expect(
      s.adapter.requests.map((r) => r.path),
      isNot(contains('/chat/conversations/c1/calls')),
    );
    s.calls.dispose();
  });

  testWidgets('call layer shows an incoming call over the app', (
    tester,
  ) async {
    final s = _setup();
    await tester.pumpWidget(
      const MaterialApp(home: CallLayer(child: Text('app'))),
    );
    expect(find.text('Trả lời'), findsNothing);
    s.calls.handle(
      _frame('chat.call.invite', {
        'call_id': 'k4',
        'media': 'video',
        'sdp': 'v=0',
        'caller': {'name': 'Linh Đào'},
      }),
    );
    await tester.pump();
    expect(find.text('Linh Đào'), findsOneWidget);
    expect(find.text('Cuộc gọi video đến'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.call_end_rounded));
    await tester.pump();
    expect(find.text('Cuộc gọi bị từ chối'), findsOneWidget);
    await tester.pump(CallController.showEndFor);
    expect(find.text('Từ chối'), findsNothing);
    s.calls.dispose();
  });
}
