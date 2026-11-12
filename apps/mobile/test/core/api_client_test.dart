import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_client.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/network/session_tokens.dart';

typedef Reply = FutureOr<ResponseBody> Function(RequestOptions request);

class FakeAdapter implements HttpClientAdapter {
  FakeAdapter(this.reply);
  final Reply reply;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return reply(options);
  }

  @override
  void close({bool force = false}) {}
}

class FakeTokens implements SessionTokens {
  FakeTokens(this.accessToken, {this.next});
  @override
  String? accessToken;
  final String? next;
  Completer<void>? gate;
  int refreshes = 0;

  @override
  Future<String?> refresh() async {
    refreshes++;
    await gate?.future;
    accessToken = next;
    return next;
  }
}

ResponseBody json(int status, Object body) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

Map<String, Object?> ok(Object? data) => {
  'success': true,
  'data': data,
  'error': null,
  'meta': {'timestamp': '2026-11-12T00:00:00Z', 'request_id': 'r'},
};

Map<String, Object?> fail(String code, [String message = '']) => {
  'success': false,
  'data': null,
  'error': {'code': code, 'message': message},
  'meta': {'timestamp': '2026-11-12T00:00:00Z', 'request_id': 'r'},
};

String? bearer(RequestOptions r) => r.headers['Authorization'] as String?;

/// 401 for the stale token `t1`, success for anything else.
ResponseBody staleThenOk(RequestOptions r) => bearer(r) == 'Bearer t1'
    ? json(401, fail('TOKEN_EXPIRED'))
    : json(200, ok({'id': 'a'}));

(ApiClient, FakeAdapter) client(Reply reply, SessionTokens tokens) {
  final adapter = FakeAdapter(reply);
  final dio = Dio()..httpClientAdapter = adapter;
  return (
    ApiClient(origin: 'https://x.app', tokens: tokens, dio: dio),
    adapter,
  );
}

Object? id(Object? data) => data;

void main() {
  test('unwraps_envelope_data', () async {
    final (api, _) = client(
      (_) => json(200, ok({'id': 'a'})),
      FakeTokens('t1'),
    );
    expect(await api.get('/me', decode: id), {'id': 'a'});
  });

  test('sends_mobile_headers_and_bearer', () async {
    final (api, adapter) = client((_) => json(200, ok(null)), FakeTokens('t1'));
    await api.get('/me', query: {'q': 'x', 'skip': null}, decode: id);
    final r = adapter.requests.single;
    expect(r.uri.toString(), 'https://x.app/api/v1/me?q=x');
    expect(r.headers['X-Client-Type'], 'mobile');
    expect(r.headers['Accept-Language'], 'vi');
    expect(bearer(r), 'Bearer t1');
  });

  test('no_bearer_without_session', () async {
    final (api, adapter) = client((_) => json(200, ok(null)), FakeTokens(null));
    await api.get('/assets', decode: id);
    expect(bearer(adapter.requests.single), isNull);
  });

  test('error_envelope_throws_api_exception', () async {
    final (api, _) = client(
      (_) => json(409, fail('DUPLICATE_HASH', 'dup')),
      FakeTokens('t1'),
    );
    await expectLater(
      api.post('/assets', body: {}, decode: id),
      throwsA(
        isA<ApiException>()
            .having((e) => e.code, 'code', 'DUPLICATE_HASH')
            .having((e) => e.status, 'status', 409),
      ),
    );
  });

  test('401_refreshes_then_retries_once', () async {
    final tokens = FakeTokens('t1', next: 't2');
    final (api, adapter) = client(staleThenOk, tokens);
    expect(await api.get('/me', decode: id), {'id': 'a'});
    expect(tokens.refreshes, 1);
    expect(adapter.requests.map(bearer), ['Bearer t1', 'Bearer t2']);
  });

  test('concurrent_401_refreshes_once', () async {
    final tokens = FakeTokens('t1', next: 't2')..gate = Completer<void>();
    final (api, _) = client(staleThenOk, tokens);
    final calls = [for (var i = 0; i < 5; i++) api.get('/me', decode: id)];
    await pumpEventQueue();
    tokens.gate!.complete();
    expect(await Future.wait(calls), List.filled(5, {'id': 'a'}));
    expect(tokens.refreshes, 1);
  });

  test('401_after_another_refresh_retries_without_refreshing', () async {
    final tokens = FakeTokens('t1', next: 't3');
    // The token rotated (to t2) while this request was in flight.
    final (api, adapter) = client((r) {
      if (bearer(r) == 'Bearer t1') {
        tokens.accessToken = 't2';
        return json(401, fail('TOKEN_EXPIRED'));
      }
      return json(200, ok({'id': 'a'}));
    }, tokens);
    expect(await api.get('/me', decode: id), {'id': 'a'});
    expect(tokens.refreshes, 0);
    expect(adapter.requests.map(bearer), ['Bearer t1', 'Bearer t2']);
  });

  test('refresh_failure_throws_401_without_retry_loop', () async {
    final tokens = FakeTokens('t1');
    final (api, adapter) = client(staleThenOk, tokens);
    await expectLater(
      api.get('/me', decode: id),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)),
    );
    expect(adapter.requests, hasLength(1));
  });

  test('no_refresh_option_skips_refresh', () async {
    final tokens = FakeTokens('t1', next: 't2');
    final (api, _) = client((_) => json(401, fail('TOKEN_INVALID')), tokens);
    await expectLater(
      api.post('/auth/refresh', body: {}, decode: id, noRefresh: true),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)),
    );
    expect(tokens.refreshes, 0);
  });

  test('network_error_maps_to_network_exception', () async {
    final (api, _) = client(
      (r) => throw DioException.connectionError(
        requestOptions: r,
        reason: 'offline',
      ),
      FakeTokens('t1'),
    );
    await expectLater(
      api.get('/me', decode: id),
      throwsA(same(ApiException.network)),
    );
  });

  test('non_json_error_body_maps_to_status', () async {
    final (api, _) = client(
      (_) => ResponseBody.fromString(
        '<html>bad gateway</html>',
        502,
        headers: {
          Headers.contentTypeHeader: ['text/html'],
        },
      ),
      FakeTokens('t1'),
    );
    await expectLater(
      api.get('/me', decode: id),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'HTTP_502')),
    );
  });

  test('put_patch_delete_use_their_methods', () async {
    final (api, adapter) = client((_) => json(200, ok(null)), FakeTokens('t'));
    await api.put('/a', body: {}, decode: id);
    await api.patch('/a', body: {}, decode: id);
    await api.delete('/a', decode: id);
    expect(adapter.requests.map((r) => r.method), ['PUT', 'PATCH', 'DELETE']);
  });

  test('upload_retry_builds_a_fresh_form', () async {
    final tokens = FakeTokens('t1', next: 't2');
    final (api, adapter) = client(staleThenOk, tokens);
    var built = 0;
    final out = await api.upload('/profiles/me/avatar', () {
      built++;
      return FormData.fromMap({'file': MultipartFile.fromString('x')});
    }, decode: id);
    expect(out, {'id': 'a'});
    expect(built, 2);
    expect(adapter.requests.last.data, isA<FormData>());
  });
}
