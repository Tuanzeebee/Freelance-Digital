import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'api_exception.dart';
import 'network_status.dart';
import 'session_tokens.dart';

/// Turns the envelope's `data` into the caller's type.
typedef Decode<T> = T Function(Object? data);

/// The one HTTP client for the Gateway (`<origin>/api/v1`), mirroring
/// `apps/web/lib/api.ts`: reads the `{success, data, error, meta}` envelope,
/// sends the Bearer access token and, on 401, refreshes once (shared by all
/// requests in flight) and retries once.
class ApiClient {
  ApiClient({required this.origin, required this.tokens, Dio? dio})
    : _dio = dio ?? Dio() {
    _dio.options
      ..baseUrl = '$origin/api/v1'
      ..connectTimeout = const Duration(seconds: 15)
      ..receiveTimeout = const Duration(seconds: 30)
      ..followRedirects = false
      ..validateStatus = ((_) => true)
      ..headers.addAll({
        'Accept': 'application/json',
        'Accept-Language': 'vi',
        'X-Client-Type': 'mobile',
      });
  }

  /// The Gateway origin, e.g. `https://provaspace.app`.
  final String origin;
  final SessionTokens tokens;
  final Dio _dio;
  Future<String?>? _refreshing;

  Future<T> get<T>(
    String path, {
    Map<String, Object?>? query,
    required Decode<T> decode,
    CancelToken? cancel,
  }) => _send('GET', path, query: query, decode: decode, cancel: cancel);

  Future<T> post<T>(
    String path, {
    Object? body,
    required Decode<T> decode,
    bool noRefresh = false,
    bool raw = false,
    Map<String, String>? headers,
  }) => _send(
    'POST',
    path,
    body: body,
    decode: decode,
    noRefresh: noRefresh,
    raw: raw,
    headers: headers,
  );

  Future<T> put<T>(String path, {Object? body, required Decode<T> decode}) =>
      _send('PUT', path, body: body, decode: decode);

  /// [headers] carries e.g. `If-Match` for optimistic concurrency.
  Future<T> patch<T>(
    String path, {
    Object? body,
    Map<String, String>? headers,
    required Decode<T> decode,
  }) => _send('PATCH', path, body: body, headers: headers, decode: decode);

  Future<T> delete<T>(String path, {Object? body, required Decode<T> decode}) =>
      _send('DELETE', path, body: body, decode: decode);

  /// Multipart POST. A FormData stream is single-use, so [form] is a factory:
  /// the 401 retry builds a fresh one.
  Future<T> upload<T>(
    String path,
    FormData Function() form, {
    required Decode<T> decode,
    void Function(int sent, int total)? onProgress,
  }) => _send('POST', path, form: form, decode: decode, onProgress: onProgress);

  /// GET of a file body (attachment content). Errors still carry the envelope.
  Future<Uint8List> bytes(String path) => _send(
    'GET',
    path,
    bytes: true,
    decode: (d) => Uint8List.fromList(d! as List<int>),
  );

  /// PUT straight to a presigned storage URL: no Bearer, no Gateway base.
  Future<void> putExternal(String url, List<int> data) async {
    final Response<Object?> res;
    try {
      res = await _dio.request<Object?>(
        url,
        data: Stream.fromIterable([data]),
        options: Options(
          method: 'PUT',
          headers: {Headers.contentLengthHeader: data.length},
          contentType: 'application/octet-stream',
        ),
      );
    } on DioException {
      appNetwork.reportUnreachable();
      throw ApiException.network;
    }
    final status = res.statusCode ?? 0;
    if (status < 200 || status >= 300) {
      throw ApiException.fromResponse(status, null);
    }
  }

  /// GET from a presigned storage URL straight into [path] (a bought
  /// package can be large): no Bearer, no Gateway base.
  Future<void> downloadExternal(String url, String path) async {
    final Response<Object?> res;
    try {
      res = await _dio.download(url, path);
    } on DioException {
      appNetwork.reportUnreachable();
      throw ApiException.network;
    }
    final status = res.statusCode ?? 0;
    if (status < 200 || status >= 300) {
      throw ApiException.fromResponse(status, null);
    }
  }

  Future<T> _send<T>(
    String method,
    String path, {
    Object? body,
    FormData Function()? form,
    Map<String, Object?>? query,
    required Decode<T> decode,
    bool noRefresh = false,
    CancelToken? cancel,
    ProgressCallback? onProgress,
    bool raw = false,
    bool bytes = false,
    Map<String, String>? headers,
  }) async {
    Future<Response<Object?>> fetch(String? token) => _fetch(
      method,
      path,
      form?.call() ?? body,
      query,
      token,
      cancel,
      onProgress,
      bytes,
      headers,
    );

    final sent = tokens.accessToken;
    var res = await fetch(sent);
    if (res.statusCode == 401 && !noRefresh) {
      final current = tokens.accessToken;
      // Another request already rotated the token: just use the new one.
      final token = current != null && current != sent
          ? current
          : await (_refreshing ??= tokens.refresh().whenComplete(
              () => _refreshing = null,
            ));
      if (token != null) res = await fetch(token);
    }
    final status = res.statusCode ?? 0;
    var data = res.data;
    final success = status >= 200 && status < 300;
    if (success && (bytes || raw)) return decode(data);
    if (success && (status == 204 || data == null || data == '')) {
      return decode(null);
    }
    if (data is List<int>) data = _json(data);
    if (success && data is Map && data['success'] == true) {
      return decode(data['data']);
    }
    throw ApiException.fromResponse(status, data);
  }

  static Object? _json(List<int> body) {
    try {
      return jsonDecode(utf8.decode(body));
    } on FormatException {
      return null;
    }
  }

  Future<Response<Object?>> _fetch(
    String method,
    String path,
    Object? body,
    Map<String, Object?>? query,
    String? token,
    CancelToken? cancel,
    ProgressCallback? onProgress,
    bool bytes, [
    Map<String, String>? headers,
  ]) async {
    try {
      return await _dio.request<Object?>(
        path,
        data: body,
        queryParameters: query == null
            ? null
            : {
                for (final e in query.entries)
                  if (e.value != null) e.key: e.value,
              },
        cancelToken: cancel,
        onSendProgress: onProgress,
        options: Options(
          method: method,
          headers: {
            ...?headers,
            if (token != null) 'Authorization': 'Bearer $token',
          },
          responseType: bytes ? ResponseType.bytes : null,
        ),
      );
    } on DioException catch (e) {
      if (e.type == DioExceptionType.cancel) rethrow;
      appNetwork.reportUnreachable();
      throw ApiException.network;
    }
  }
}
