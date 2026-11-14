import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'package:freelance_digital_mobile/core/network/api_client.dart';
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

Map<String, Object?> failure(String code, [String message = '']) => {
  'success': false,
  'data': null,
  'error': {'code': code, 'message': message},
  'meta': {'timestamp': '2026-11-12T00:00:00Z', 'request_id': 'r'},
};

String? bearer(RequestOptions r) => r.headers['Authorization'] as String?;

/// 401 for the stale token `t1`, success for anything else.
ResponseBody staleThenOk(RequestOptions r) => bearer(r) == 'Bearer t1'
    ? json(401, failure('TOKEN_EXPIRED'))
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
