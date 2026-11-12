/// An API call that did not succeed, with a message ready to show the user.
class ApiException implements Exception {
  const ApiException({
    required this.status,
    required this.code,
    required this.message,
    this.requestId,
  });

  /// Reads the Gateway envelope `{success, data, error, meta}`; any other body
  /// (HTML from a proxy, empty) falls back to the HTTP status.
  factory ApiException.fromResponse(int status, Object? body) {
    final json = body is Map ? body : const {};
    final error = json['error'] is Map ? json['error'] as Map : const {};
    final meta = json['meta'] is Map ? json['meta'] as Map : const {};
    final code = error['code'] is String && (error['code'] as String).isNotEmpty
        ? error['code'] as String
        : 'HTTP_$status';
    final server = error['message'] is String
        ? (error['message'] as String).trim()
        : '';
    return ApiException(
      status: status,
      code: code,
      message: _messageFor(status, code, server),
      requestId: meta['request_id'] is String
          ? meta['request_id'] as String
          : null,
    );
  }

  static const network = ApiException(
    status: 0,
    code: 'NETWORK',
    message: 'Không kết nối được Prova. Vui lòng kiểm tra mạng.',
  );

  /// HTTP status; 0 when the request never got an answer.
  final int status;
  final String code, message;
  final String? requestId;

  bool get isUnauthorized => status == 401;

  static const _busy = 'Prova đang bận. Vui lòng thử lại sau.';

  static String _messageFor(int status, String code, String server) =>
      switch (code) {
        'OTP_INVALID' => 'Mã xác thực không đúng hoặc đã hết hạn.',
        'MFA_INVALID_CODE' => 'Mã xác thực hai bước không đúng.',
        'ACCOUNT_BANNED' || 'ACCOUNT_SUSPENDED' =>
          'Tài khoản đang bị khóa. Vui lòng liên hệ hỗ trợ.',
        'ACCOUNT_LOCKED' => 'Tài khoản tạm khóa. Vui lòng thử lại sau.',
        'TOKEN_INVALID' ||
        'TOKEN_REUSED' => 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
        _ => switch (status) {
          400 => server.isNotEmpty ? server : 'Dữ liệu chưa hợp lệ.',
          401 => 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
          403 => 'Bạn không có quyền thực hiện thao tác này.',
          404 => 'Không tìm thấy dữ liệu.',
          409 =>
            server.isNotEmpty
                ? server
                : 'Dữ liệu đã tồn tại hoặc vừa thay đổi.',
          429 => 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.',
          _ => _busy,
        },
      };

  @override
  String toString() => 'ApiException($status, $code)';
}
