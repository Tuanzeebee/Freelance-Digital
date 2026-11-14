import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'auth_session.dart';

/// Auth traffic goes through the Gateway, using its existing mobile transport.
class AuthApi {
  AuthApi({required String baseUrl, http.Client? client})
    : _client = client ?? http.Client(),
      baseUrl = baseUrl.trim().replaceFirst(RegExp(r'/$'), '') {
    if (this.baseUrl.isNotEmpty) {
      final uri = Uri.parse(this.baseUrl);
      if (uri.scheme != 'https' ||
          uri.host.isEmpty ||
          uri.userInfo.isNotEmpty ||
          uri.path.isNotEmpty ||
          uri.hasQuery ||
          uri.hasFragment) {
        throw ArgumentError(
          'PROVA_API_BASE_URL must be an HTTPS Gateway origin',
        );
      }
    }
  }

  final http.Client _client;
  final String baseUrl;
  bool get configured => baseUrl.isNotEmpty;

  Future<Map<String, dynamic>> requestCode(String email) =>
      _post('/auth/email/start', {'email': email.trim()});
  Future<Map<String, dynamic>> verifyEmail(String email, String otp) =>
      _post('/auth/email/verify', {'email': email.trim(), 'otp': otp});
  Future<Map<String, dynamic>> verifyMfa(String token, String code) =>
      _post('/auth/mfa/verify', {'mfa_token': token, 'code': code});
  Future<Map<String, dynamic>> refresh(String token) =>
      _post('/auth/refresh', {'refresh_token': token});
  Future<void> logout(AuthSession session) async => _post('/auth/logout', {
    'refresh_token': session.refreshToken,
  }, access: session.accessToken);

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, String> body, {
    String? access,
  }) async {
    if (!configured) {
      throw const AuthFailure('Chưa cấu hình kết nối đăng nhập.');
    }
    try {
      final request = http.Request('POST', Uri.parse('$baseUrl/api/v1$path'))
        ..followRedirects = false
        ..headers.addAll({
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Accept-Language': 'vi',
          'X-Client-Type': 'mobile',
          if (access != null) 'Authorization': 'Bearer $access',
        })
        ..body = jsonEncode(body);
      final response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 15));
      final json = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 400 || json['success'] != true) {
        final error = json['error'];
        final code = error is Map ? error['code'] as String? ?? '' : '';
        throw AuthFailure(
          switch (code) {
            'OTP_INVALID' => 'Mã xác thực không đúng hoặc đã hết hạn.',
            'MFA_INVALID_CODE' => 'Mã xác thực hai bước không đúng.',
            'ACCOUNT_BANNED' || 'ACCOUNT_SUSPENDED' =>
              'Tài khoản đang bị khóa. Vui lòng liên hệ hỗ trợ.',
            'ACCOUNT_LOCKED' => 'Tài khoản tạm khóa. Vui lòng thử lại sau.',
            'TOKEN_INVALID' ||
            'TOKEN_REUSED' => 'Phiên đã hết hạn. Vui lòng đăng nhập bằng OTP.',
            _ =>
              response.statusCode == 429
                  ? 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.'
                  : 'Chưa thể đăng nhập. Vui lòng thử lại sau.',
          },
          code: code,
          status: response.statusCode,
        );
      }
      return json['data'] as Map<String, dynamic>? ?? {};
    } on AuthFailure {
      rethrow;
    } on TimeoutException {
      throw const AuthFailure(
        'Kết nối quá lâu. Vui lòng kiểm tra mạng và thử lại.',
      );
    } on http.ClientException {
      throw const AuthFailure(
        'Không kết nối được Prova. Vui lòng kiểm tra mạng.',
      );
    } on FormatException {
      throw const AuthFailure(
        'Phản hồi đăng nhập không hợp lệ. Vui lòng thử lại sau.',
      );
    } on TypeError {
      throw const AuthFailure(
        'Phản hồi đăng nhập không hợp lệ. Vui lòng thử lại sau.',
      );
    }
  }
}
