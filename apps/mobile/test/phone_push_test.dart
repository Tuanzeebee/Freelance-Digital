import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/push/phone_push.dart';
import 'package:freelance_digital_mobile/features/inbox/data/notification_text.dart';

void main() {
  test('a chat push goes to the messages channel with the inbox wording', () {
    final data = {'conversation_id': 'c1', 'sender_name': 'Linh'};
    final view = pushView({
      'id': 'n1',
      'kind': 'chat.message',
      'data': '{"conversation_id":"c1","sender_name":"Linh"}',
    })!;
    expect(view.channel, 'messages');
    expect(view.text, notificationText('chat.message', data));
    expect(view.route, notificationRoute('chat.message', data));
    expect(view.route, isNotNull);
  });

  test('missed calls and work notifications get their own channels', () {
    expect(
      pushView({'kind': 'chat.call_missed', 'data': '{}'})!.channel,
      'calls',
    );
    final contract = pushView({
      'kind': 'job.contract_sent',
      'data': '{"contract_id":"k1","job_title":"App","version":2}',
    })!;
    expect(contract.channel, 'work');
    expect(contract.text, contains('App'));
  });

  test('bad data still shows a generic line; no kind shows nothing', () {
    expect(pushView({'kind': 'x.y', 'data': 'not json'})!.text, isNotEmpty);
    expect(pushView({'data': '{}'}), isNull);
  });

  test('push stays off without Firebase values', () {
    expect(firebaseOptions(), isNull);
  });
}
