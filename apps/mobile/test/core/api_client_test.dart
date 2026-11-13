import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';

import '../support/api_fakes.dart';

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
      (_) => json(409, failure('DUPLICATE_HASH', 'dup')),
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
        return json(401, failure('TOKEN_EXPIRED'));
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
    final (api, _) = client((_) => json(401, failure('TOKEN_INVALID')), tokens);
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

  test('no_content_decodes_null', () async {
    final (api, _) = client(
      (_) => ResponseBody.fromString('', 204),
      FakeTokens('t'),
    );
    expect(await api.delete('/jobs/j', decode: id), isNull);
  });

  test('raw_returns_body_without_envelope', () async {
    final (api, adapter) = client(
      (_) => json(200, {'retrieval_method': 'bm25', 'matches': []}),
      FakeTokens('t'),
    );
    final out = await api.post(
      '/matching/match',
      body: {'title': 'x'},
      raw: true,
      decode: id,
    );
    expect(out, {'retrieval_method': 'bm25', 'matches': []});
    expect(bearer(adapter.requests.single), 'Bearer t');
  });

  test('raw_error_still_throws', () async {
    final (api, _) = client(
      (_) => json(503, {'detail': 'down'}),
      FakeTokens('t'),
    );
    expect(
      api.post('/matching/match', raw: true, decode: id),
      throwsA(isA<ApiException>()),
    );
  });

  test('bytes_downloads_with_bearer', () async {
    final tokens = FakeTokens('t1', next: 't2');
    final (api, adapter) = client(
      (r) => bearer(r) == 'Bearer t1'
          ? json(401, failure('TOKEN_EXPIRED'))
          : ResponseBody.fromBytes([1, 2, 3], 200),
      tokens,
    );
    final out = await api.bytes('/jobs/j/attachments/a/content');
    expect(out, [1, 2, 3]);
    expect(bearer(adapter.requests.last), 'Bearer t2');
    expect(adapter.requests.last.responseType, ResponseType.bytes);
  });

  test('bytes_error_reads_the_envelope', () async {
    final (api, _) = client(
      (_) => json(403, failure('NDA_REQUIRED')),
      FakeTokens('t'),
    );
    expect(
      api.bytes('/jobs/j/attachments/a/content'),
      throwsA(
        isA<ApiException>().having((e) => e.code, 'code', 'NDA_REQUIRED'),
      ),
    );
  });

  test('external_put_has_no_authorization', () async {
    final (api, adapter) = client(
      (_) => ResponseBody.fromString('', 200),
      FakeTokens('t'),
    );
    await api.putExternal('https://storage.example/b/k?sig=1', [7, 8]);
    final r = adapter.requests.single;
    expect(r.method, 'PUT');
    expect(r.uri.toString(), 'https://storage.example/b/k?sig=1');
    expect(r.headers.containsKey('Authorization'), isFalse);
  });

  test('external_put_failure_throws', () async {
    final (api, _) = client(
      (_) => ResponseBody.fromString('denied', 403),
      FakeTokens('t'),
    );
    expect(
      api.putExternal('https://storage.example/b/k', [1]),
      throwsA(isA<ApiException>()),
    );
  });
}
