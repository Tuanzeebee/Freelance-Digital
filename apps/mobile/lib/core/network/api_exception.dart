/// An API call that did not succeed, with a message ready to show the user.
class ApiException implements Exception {
  const ApiException({
    required this.status,
    required this.code,
    required this.message,
    this.requestId,
    this.fields = const {},
    this.details = const {},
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
    final details = error['details'] is Map
        ? (error['details'] as Map).cast<String, Object?>()
        : const <String, Object?>{};
    return ApiException(
      status: status,
      code: code,
      details: details,
      message: _messageFor(status, code, server, details),
      requestId: meta['request_id'] is String
          ? meta['request_id'] as String
          : null,
      fields: {
        if (error['details'] case {'fields': final Map f})
          for (final e in f.entries) '${e.key}': '${e.value}',
      },
    );
  }

  /// An error the app raises itself (demo repositories) with the same
  /// copy as the server's [code].
  factory ApiException.of(int status, String code) =>
      ApiException.fromResponse(status, {
        'error': {'code': code},
      });

  static const network = ApiException(
    status: 0,
    code: 'NETWORK',
    message: 'Không kết nối được Prova. Vui lòng kiểm tra mạng.',
  );

  /// HTTP status; 0 when the request never got an answer.
  final int status;
  final String code, message;
  final String? requestId;

  /// `error.details.fields` of a VALIDATION_ERROR: field → server message.
  final Map<String, String> fields;

  /// `error.details` as sent, e.g. `limit`, `active`, `cost`, `balance`.
  final Map<String, Object?> details;

  bool get isUnauthorized => status == 401;

  static const _busy = 'Prova đang bận. Vui lòng thử lại sau.';

  static String _messageFor(
    int status,
    String code,
    String server,
    Map<String, Object?> details,
  ) => switch (code) {
    'OTP_INVALID' => 'Mã xác thực không đúng hoặc đã hết hạn.',
    'ASSET_NOT_REGISTERED' =>
      'Tài sản cần đăng ký on-chain xong mới đăng bán được.',
    'ASSET_FROZEN' => 'Tài sản đang tạm ngừng bán vì có báo cáo vi phạm.',
    'PRICE_REQUIRED' => 'Đặt giá bán trên web trước khi đăng bán.',
    'EXCLUSIVE_SOLD' =>
      'Giấy phép độc quyền của tài sản này đã bán nên không sửa được các gói.',
    'PRECONDITION_FAILED' => 'Tài sản vừa thay đổi. Tải lại rồi thử lại.',
    'STEP_UP_REQUIRED' =>
      'Đăng nhập lại bằng mã email hoặc mã 2FA rồi đổi tài khoản nhận tiền trong 15 phút.',
    'MFA_INVALID_CODE' => 'Mã xác thực hai bước không đúng.',
    'ACCOUNT_BANNED' ||
    'ACCOUNT_SUSPENDED' => 'Tài khoản đang bị khóa. Vui lòng liên hệ hỗ trợ.',
    'ACCOUNT_LOCKED' => 'Tài khoản tạm khóa. Vui lòng thử lại sau.',
    'TOKEN_INVALID' ||
    'TOKEN_REUSED' => 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
    'USERNAME_TAKEN' => 'Username đã có người dùng.',
    'USERNAME_INVALID' =>
      'Username gồm 3–30 chữ thường, số hoặc dấu gạch ngang ở giữa.',
    'USERNAME_RESERVED' => 'Username này không được dùng.',
    'USERNAME_LOCKED' => 'Username chỉ được đổi một lần.',
    'FIELD_NOT_ALLOWED' ||
    'FREELANCER_ONLY' => 'Vai trò của bạn không sửa được mục này.',
    'SKILL_LIMIT_EXCEEDED' => 'Tối đa 20 kỹ năng.',
    'SKILL_UNKNOWN' => 'Kỹ năng không có trong danh mục.',
    'PROFILE_NOT_FOUND' => 'Không tìm thấy hồ sơ.',
    'IMAGE_TOO_LARGE' => 'Ảnh tối đa 5 MB.',
    'REVIEW_ALREADY_SUBMITTED' => 'Bạn đã đánh giá đơn hàng này.',
    'REVIEW_NOT_ELIGIBLE' => 'Đơn hàng này chưa thể đánh giá.',
    'REVIEW_WINDOW_CLOSED' => 'Đã hết hạn đánh giá đơn hàng này.',
    'KYC_ALREADY_PENDING' => 'Hồ sơ của bạn đang được duyệt.',
    'KYC_ALREADY_APPROVED' => 'Danh tính của bạn đã được xác minh.',
    'KYC_RATE_LIMITED' =>
      'Bạn đã gửi quá nhiều lần trong 24 giờ. Hãy thử lại sau.',
    'KYC_COOLDOWN' =>
      'Hồ sơ bị từ chối nhiều lần nên tạm thời chưa gửi lại được.',
    'KYC_CHALLENGE_LIMIT' =>
      'Bạn đã thử quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.',
    'KYC_CHALLENGE_INVALID' =>
      'Mã chụp ảnh đã hết hạn. Hãy chụp lại với mã mới.',
    'KYC_CONSENT_REQUIRED' =>
      'Nội dung đồng ý vừa được cập nhật. Hãy cập nhật ứng dụng rồi thử lại.',
    'KYC_INVALID_DECLARED_NAME' => 'Họ tên chưa hợp lệ.',
    'KYC_INVALID_DECLARED_DOB' => 'Ngày sinh chưa hợp lệ.',
    'KYC_INVALID_DECLARED_NUMBER' => 'Số giấy tờ chưa đúng định dạng.',
    'KYC_INVALID_DECLARED_EXPIRY' =>
      'Giấy tờ đã hết hạn hoặc ngày hết hạn chưa đúng.',
    'KYC_BAD_DOC_TYPE' => 'Loại giấy tờ chưa đúng.',
    'KYC_IMAGE_REQUIRED' => 'Vui lòng chụp đủ ảnh giấy tờ và chân dung.',
    'IMAGE_INVALID' =>
      'Có ảnh không đọc được. Hãy dùng ảnh JPG, PNG hoặc WebP.',
    'OWN_JOB' => 'Bạn không thể ứng tuyển job của chính mình.',
    'ALREADY_APPLIED' => 'Bạn đã ứng tuyển job này.',
    'NDA_REQUIRED' => 'Hãy ký NDA của job trước.',
    'NDA_CHANGED' => 'NDA vừa được cập nhật. Hãy đọc và ký lại bản mới.',
    'JOB_CHANGED' => 'Job vừa được sửa thêm. Hãy xem lại thay đổi mới nhất.',
    'POSTING_BLOCKED' =>
      'Tài khoản tạm thời không đăng được job vì tệp bị từ chối nhiều lần.',
    'ATTACHMENTS_PENDING' => 'Còn tệp đang được quét. Hãy chờ quét xong.',
    'ATTACHMENT_LIMIT' => 'Mỗi job tối đa 10 tệp đính kèm.',
    'SCAN_UNAVAILABLE' => 'Hệ thống quét tệp đang bận. Hãy thử lại sau.',
    'INVITATION_LIMIT' =>
      'Bạn đã mời quá số lượng cho phép (20 người mỗi ngày, 50 người mỗi job).',
    'CONTRACT_EXISTS' => 'Đề xuất này đã có hợp đồng.',
    'TERMINATED_ON_JOB' =>
      'Bạn từng có hợp đồng bị chấm dứt ở job này nên không ứng tuyển lại được.',
    'INVALID_STATE' => 'Trạng thái đã thay đổi. Hãy tải lại rồi thử lại.',
    'CONTRACT_CHANGED' => 'Hợp đồng vừa có phiên bản mới. Hãy đọc lại rồi ký.',
    'PARTY_INFO_REQUIRED' =>
      'Hãy lưu thông tin pháp lý (họ tên, địa chỉ) trước khi ký.',
    'NDA_LOCKED_BY_CONTRACT' =>
      'NDA đang khoá vì hợp đồng đã gửi. Sửa hợp đồng về nháp trước.',
    'ALREADY_RESPONDED' => 'Bạn đã gửi giải trình cho lần chấm dứt này.',
    'CONTRACT_COMPLETED' =>
      'Hợp đồng vừa hoàn tất nên không chấm dứt được nữa.',
    'REVISIONS_EXHAUSTED' => 'Milestone này đã dùng hết số lần yêu cầu sửa.',
    'FILE_EXPIRED' => 'Tệp đã hết thời gian lưu trữ.',
    'PROJECT_LIMIT_REACHED' => switch ((details['active'], details['limit'])) {
      (final num active, final num limit) =>
        'Bạn đang có ${active.toInt()}/${limit.toInt()} dự án. Đóng hoặc tạm dừng một mục để đăng tiếp.',
      _ => 'Bạn đã dùng hết số dự án. Đóng hoặc tạm dừng một mục để đăng tiếp.',
    },
    'LICENSE_SOLD_OUT' => 'Gói giấy phép này đã hết suất.',
    'ALREADY_PURCHASED' => 'Bạn đã có tài sản này.',
    'OFFER_UNAVAILABLE' => 'Tài sản hiện không còn được bán.',
    'ORDER_OPEN' => 'Bạn còn một đơn đang chờ xử lý cho tài sản này.',
    'RAIL_UNAVAILABLE' => 'Tài sản này chưa hỗ trợ phương thức đã chọn.',
    'SELF_PURCHASE' => 'Đây là tài sản của chính bạn.',
    'CLAIM_WINDOW_CLOSED' => 'Đã hết thời hạn khiếu nại cho đơn này.',
    'CLAIM_WINDOW_OVER' =>
      'Đã hết thời hạn báo lỗi sau mua cho đơn này. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm.',
    'NO_HOLDBACK' =>
      'Đơn này không còn khoản giữ lại nào để hoàn, nên không gửi được yêu cầu hoàn tiền sau mua.',
    'ALREADY_CLAIMED' =>
      'Đơn này đã có một yêu cầu sau mua. Theo dõi ở mục Tranh chấp.',
    'USE_POST_RELEASE_CLAIM' =>
      'Đơn đã hoàn tất. Hãy dùng nút Báo lỗi sau mua trong trang đơn hàng.',
    'INSUFFICIENT_CREDITS' =>
      'Không đủ AI Credit cho lần này. Credit được cấp lại vào kỳ tới.',
    'COST_CHANGED' => 'Số Credit cần dùng vừa thay đổi, hãy xác nhận lại.',
    'CHAT_BLOCKED' => 'Không thể gửi tin nhắn trong cuộc trò chuyện này.',
    'ACCOUNT_DELETION_PENDING' =>
      'Tài khoản đang chờ xoá nên không đăng nhập được. Liên hệ hỗ trợ nếu đây là nhầm lẫn.',
    'DELETION_EMAIL_MISMATCH' => 'Thông tin xác nhận không khớp với tài khoản.',
    'STAFF_ACCOUNT' =>
      'Tài khoản nhân sự không tự xoá được. Hãy liên hệ quản trị viên.',
    'TERMS_VERSION_INVALID' =>
      'Điều khoản vừa được cập nhật. Hãy đọc lại rồi đồng ý.',
    _ => switch (status) {
      400 => server.isNotEmpty ? server : 'Dữ liệu chưa hợp lệ.',
      401 => 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
      403 => 'Bạn không có quyền thực hiện thao tác này.',
      404 => 'Không tìm thấy dữ liệu.',
      409 =>
        server.isNotEmpty ? server : 'Dữ liệu đã tồn tại hoặc vừa thay đổi.',
      429 => 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.',
      _ => _busy,
    },
  };

  @override
  String toString() => 'ApiException($status, $code)';
}
