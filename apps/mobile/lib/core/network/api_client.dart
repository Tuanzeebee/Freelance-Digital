import 'package:dio/dio.dart';

import 'api_exception.dart';
import 'session_tokens.dart';

/// Turns the envelope's `data` into the caller's type.
typedef Decode<T> = T Function(Object? data);

/// The one HTTP client for the Gateway (`<origin>/api/v1`), mirroring
/// `apps/web/lib/api.ts`: reads the `{success, data, error, meta}` envelope,
/// sends the Bearer access token and, on 401, refreshes once (shared by all
/// requests in flight) and retries once.
class ApiClient {
  ApiClient({required String origin, required this.tokens, Dio? dio})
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
  }) => _send('POST', path, body: body, decode: decode, noRefresh: noRefresh);

  Future<T> put<T>(String path, {Object? body, required Decode<T> decode}) =>
      _send('PUT', path, body: body, decode: decode);

  Future<T> patch<T>(String path, {Object? body, required Decode<T> decode}) =>
      _send('PATCH', path, body: body, decode: decode);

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
  }) async {
    Future<Response<Object?>> fetch(String? token) => _fetch(
      method,
      path,
      form?.call() ?? body,
      query,
      token,
      cancel,
      onProgress,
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
    final data = res.data;
    if (status >= 200 &&
        status < 300 &&
        data is Map &&
        data['success'] == true) {
      return decode(data['data']);
    }
    throw ApiException.fromResponse(status, data);
  }

  Future<Response<Object?>> _fetch(
    String method,
    String path,
    Object? body,
    Map<String, Object?>? query,
    String? token,
    CancelToken? cancel,
    ProgressCallback? onProgress,
  ) async {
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
          headers: {if (token != null) 'Authorization': 'Bearer $token'},
        ),
      );
    } on DioException catch (e) {
      if (e.type == DioExceptionType.cancel) rethrow;
      throw ApiException.network;
    }
  }
}
