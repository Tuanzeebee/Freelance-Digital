import '../config/app_prefs.dart';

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

  /// One instance per language, so callers can still compare with `same`.
  static ApiException get network => AppPrefs.english ? _networkEn : _networkVi;
  static const _networkVi = ApiException(
    status: 0,
    code: 'NETWORK',
    message:
        'Không kết nối được Prova. Vui lòng kiểm tra mạng.', // vi-only: the Vietnamese instance
  );
  static const _networkEn = ApiException(
    status: 0,
    code: 'NETWORK',
    message: 'Cannot reach Prova. Please check your connection.',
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

  static String get _busy => tr(
    'Prova đang bận. Vui lòng thử lại sau.',
    'Prova is busy. Please try again later.',
  );

  static String _messageFor(
    int status,
    String code,
    String server,
    Map<String, Object?> details,
  ) => switch (code) {
    'OTP_INVALID' => tr(
      'Mã xác thực không đúng hoặc đã hết hạn.',
      'The code is wrong or has expired.',
    ),
    'ASSET_NOT_REGISTERED' => tr(
      'Tài sản cần đăng ký trên blockchain xong mới đăng bán được.',
      'The asset can be listed once its blockchain registration is done.',
    ),
    'ASSET_FROZEN' => tr(
      'Tài sản đang tạm ngừng bán vì có báo cáo vi phạm.',
      'The asset is paused because of a violation report.',
    ),
    'PRICE_REQUIRED' => tr(
      'Đặt giá bán trên web trước khi đăng bán.',
      'Set a price on the web before listing.',
    ),
    'EXCLUSIVE_SOLD' => tr(
      'Giấy phép độc quyền của tài sản này đã bán nên không sửa được các gói.',
      'The exclusive license of this asset is sold, so its tiers cannot be edited.',
    ),
    'PRECONDITION_FAILED' => tr(
      'Tài sản vừa thay đổi. Tải lại rồi thử lại.',
      'The asset just changed. Reload and try again.',
    ),
    'STEP_UP_REQUIRED' => tr(
      'Đăng nhập lại bằng mã email hoặc mã 2FA rồi đổi tài khoản nhận tiền trong 15 phút.',
      'Sign in again with an email or 2FA code, then change the payout account within 15 minutes.',
    ),
    'MFA_INVALID_CODE' => tr(
      'Mã xác thực hai bước không đúng.',
      'The two-step code is wrong.',
    ),
    'ACCOUNT_BANNED' || 'ACCOUNT_SUSPENDED' => tr(
      'Tài khoản đang bị khóa. Vui lòng liên hệ hỗ trợ.',
      'The account is locked. Please contact support.',
    ),
    'ACCOUNT_LOCKED' => tr(
      'Tài khoản tạm khóa. Vui lòng thử lại sau.',
      'The account is temporarily locked. Please try again later.',
    ),
    'TOKEN_INVALID' || 'TOKEN_REUSED' => tr(
      'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
      'Your session expired. Please sign in again.',
    ),
    'USERNAME_TAKEN' => tr(
      'Username đã có người dùng.',
      'That username is taken.',
    ),
    'USERNAME_INVALID' => tr(
      'Username gồm 3–30 chữ thường, số hoặc dấu gạch ngang ở giữa.',
      'A username has 3–30 lowercase letters, digits or inner hyphens.',
    ),
    'USERNAME_RESERVED' => tr(
      'Username này không được dùng.',
      'This username is not allowed.',
    ),
    'USERNAME_LOCKED' => tr(
      'Username chỉ được đổi một lần.',
      'The username can only be changed once.',
    ),
    'FIELD_NOT_ALLOWED' || 'FREELANCER_ONLY' => tr(
      'Vai trò của bạn không sửa được mục này.',
      'Your role cannot edit this.',
    ),
    'SKILL_LIMIT_EXCEEDED' => tr('Tối đa 20 kỹ năng.', 'At most 20 skills.'),
    'SKILL_UNKNOWN' => tr(
      'Kỹ năng không có trong danh mục.',
      'That skill is not in the catalog.',
    ),
    'PROFILE_NOT_FOUND' => tr('Không tìm thấy hồ sơ.', 'Profile not found.'),
    'IMAGE_TOO_LARGE' => tr('Ảnh tối đa 5 MB.', 'Images up to 5 MB.'),
    'REVIEW_ALREADY_SUBMITTED' => tr(
      'Bạn đã đánh giá đơn hàng này.',
      'You already reviewed this order.',
    ),
    'REVIEW_NOT_ELIGIBLE' => tr(
      'Đơn hàng này chưa thể đánh giá.',
      'This order cannot be reviewed yet.',
    ),
    'REVIEW_WINDOW_CLOSED' => tr(
      'Đã hết hạn đánh giá đơn hàng này.',
      'The review period for this order is over.',
    ),
    'KYC_ALREADY_PENDING' => tr(
      'Hồ sơ của bạn đang được duyệt.',
      'Your submission is under review.',
    ),
    'KYC_ALREADY_APPROVED' => tr(
      'Danh tính của bạn đã được xác minh.',
      'Your identity is already verified.',
    ),
    'KYC_RATE_LIMITED' => tr(
      'Bạn đã gửi quá nhiều lần trong 24 giờ. Hãy thử lại sau.',
      'Too many submissions in 24 hours. Try again later.',
    ),
    'KYC_COOLDOWN' => tr(
      'Hồ sơ bị từ chối nhiều lần nên tạm thời chưa gửi lại được.',
      'The submission was rejected several times, so it cannot be sent again for now.',
    ),
    'KYC_CHALLENGE_LIMIT' => tr(
      'Bạn đã thử quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.',
      'Too many tries today. Try again tomorrow.',
    ),
    'KYC_CHALLENGE_INVALID' => tr(
      'Mã chụp ảnh đã hết hạn. Hãy chụp lại với mã mới.',
      'The photo code expired. Take the photos again with the new code.',
    ),
    'KYC_CONSENT_REQUIRED' => tr(
      'Nội dung đồng ý vừa được cập nhật. Hãy cập nhật ứng dụng rồi thử lại.',
      'The consent text was just updated. Update the app and try again.',
    ),
    'KYC_INVALID_DECLARED_NAME' => tr(
      'Họ tên chưa hợp lệ.',
      'The full name is not valid.',
    ),
    'KYC_INVALID_DECLARED_DOB' => tr(
      'Ngày sinh chưa hợp lệ.',
      'The date of birth is not valid.',
    ),
    'KYC_INVALID_DECLARED_NUMBER' => tr(
      'Số giấy tờ chưa đúng định dạng.',
      'The ID number format is wrong.',
    ),
    'KYC_INVALID_DECLARED_EXPIRY' => tr(
      'Giấy tờ đã hết hạn hoặc ngày hết hạn chưa đúng.',
      'The ID has expired or the expiry date is wrong.',
    ),
    'KYC_BAD_DOC_TYPE' => tr('Loại giấy tờ chưa đúng.', 'Wrong ID type.'),
    'KYC_IMAGE_REQUIRED' => tr(
      'Vui lòng chụp đủ ảnh giấy tờ và chân dung.',
      'Please take all ID and portrait photos.',
    ),
    'IMAGE_INVALID' => tr(
      'Có ảnh không đọc được. Hãy dùng ảnh JPG, PNG hoặc WebP.',
      'A photo could not be read. Use JPG, PNG or WebP.',
    ),
    'OWN_JOB' => tr(
      'Bạn không thể ứng tuyển job của chính mình.',
      'You cannot apply to your own job.',
    ),
    'ALREADY_APPLIED' => tr(
      'Bạn đã ứng tuyển job này.',
      'You already applied to this job.',
    ),
    'NDA_REQUIRED' => tr(
      'Hãy ký NDA của job trước.',
      'Sign the job NDA first.',
    ),
    'NDA_CHANGED' => tr(
      'NDA vừa được cập nhật. Hãy đọc và ký lại bản mới.',
      'The NDA was just updated. Read and sign the new version.',
    ),
    'JOB_CHANGED' => tr(
      'Job vừa được sửa thêm. Hãy xem lại thay đổi mới nhất.',
      'The job was just edited again. Review the latest changes.',
    ),
    'POSTING_BLOCKED' => tr(
      'Tài khoản tạm thời không đăng được job vì tệp bị từ chối nhiều lần.',
      'The account cannot post jobs for now because files were rejected several times.',
    ),
    'ATTACHMENTS_PENDING' => tr(
      'Còn tệp đang được quét. Hãy chờ quét xong.',
      'Files are still being scanned. Wait until the scan is done.',
    ),
    'ATTACHMENT_LIMIT' => tr(
      'Mỗi job tối đa 10 tệp đính kèm.',
      'Each job can have at most 10 attachments.',
    ),
    'SCAN_UNAVAILABLE' => tr(
      'Hệ thống quét tệp đang bận. Hãy thử lại sau.',
      'The file scanner is busy. Try again later.',
    ),
    'INVITATION_LIMIT' => tr(
      'Bạn đã mời quá số lượng cho phép (20 người mỗi ngày, 50 người mỗi job).',
      'You reached the invite limit (20 people a day, 50 per job).',
    ),
    'CONTRACT_EXISTS' => tr(
      'Đề xuất này đã có hợp đồng.',
      'This proposal already has a contract.',
    ),
    'TERMINATED_ON_JOB' => tr(
      'Bạn từng có hợp đồng bị chấm dứt ở job này nên không ứng tuyển lại được.',
      'You had a terminated contract on this job, so you cannot apply again.',
    ),
    'INVALID_STATE' => tr(
      'Trạng thái đã thay đổi. Hãy tải lại rồi thử lại.',
      'The status changed. Reload and try again.',
    ),
    'CONTRACT_CHANGED' => tr(
      'Hợp đồng vừa có phiên bản mới. Hãy đọc lại rồi ký.',
      'The contract has a new version. Read it again, then sign.',
    ),
    'PARTY_INFO_REQUIRED' => tr(
      'Hãy lưu thông tin pháp lý (họ tên, địa chỉ) trước khi ký.',
      'Save your legal details (name, address) before signing.',
    ),
    'NDA_LOCKED_BY_CONTRACT' => tr(
      'NDA đang khoá vì hợp đồng đã gửi. Sửa hợp đồng về nháp trước.',
      'The NDA is locked because the contract was sent. Return the contract to draft first.',
    ),
    'ALREADY_RESPONDED' => tr(
      'Bạn đã gửi giải trình cho lần chấm dứt này.',
      'You already sent a response to this termination.',
    ),
    'CONTRACT_COMPLETED' => tr(
      'Hợp đồng vừa hoàn tất nên không chấm dứt được nữa.',
      'The contract just completed, so it can no longer be ended.',
    ),
    'REVISIONS_EXHAUSTED' => tr(
      'Milestone này đã dùng hết số lần yêu cầu sửa.',
      'This milestone has used all its revision requests.',
    ),
    'FILE_EXPIRED' => tr(
      'Tệp đã hết thời gian lưu trữ.',
      'The file is past its storage time.',
    ),
    'PROJECT_LIMIT_REACHED' => switch ((details['active'], details['limit'])) {
      (final num active, final num limit) => tr(
        'Bạn đang có ${active.toInt()}/${limit.toInt()} dự án. Đóng hoặc tạm dừng một mục để đăng tiếp.',
        'You have ${active.toInt()}/${limit.toInt()} projects. Close or pause one to post more.',
      ),
      _ => tr(
        'Bạn đã dùng hết số dự án. Đóng hoặc tạm dừng một mục để đăng tiếp.',
        'You used all your projects. Close or pause one to post more.',
      ),
    },
    'LICENSE_SOLD_OUT' => tr(
      'Gói giấy phép này đã hết suất.',
      'This license tier is sold out.',
    ),
    'ALREADY_PURCHASED' => tr(
      'Bạn đã có tài sản này.',
      'You already own this asset.',
    ),
    'OFFER_UNAVAILABLE' => tr(
      'Tài sản hiện không còn được bán.',
      'This asset is no longer for sale.',
    ),
    'ORDER_OPEN' => tr(
      'Bạn còn một đơn đang chờ xử lý cho tài sản này.',
      'You have a pending order for this asset.',
    ),
    'RAIL_UNAVAILABLE' => tr(
      'Tài sản này chưa hỗ trợ phương thức đã chọn.',
      'This asset does not support the chosen method yet.',
    ),
    'SELF_PURCHASE' => tr(
      'Đây là tài sản của chính bạn.',
      'This is your own asset.',
    ),
    'CLAIM_WINDOW_CLOSED' => tr(
      'Đã hết thời hạn khiếu nại cho đơn này.',
      'The claim period for this order is over.',
    ),
    'CLAIM_WINDOW_OVER' => tr(
      'Đã hết thời hạn báo lỗi sau mua cho đơn này. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm.',
      'The after-purchase reporting period for this order is over. For malware or copyright issues, use Report a violation.',
    ),
    'NO_HOLDBACK' => tr(
      'Đơn này không còn khoản giữ lại nào để hoàn, nên không gửi được yêu cầu hoàn tiền sau mua.',
      'This order has no held amount left, so an after-purchase refund cannot be requested.',
    ),
    'ALREADY_CLAIMED' => tr(
      'Đơn này đã có một yêu cầu sau mua. Theo dõi ở mục Tranh chấp.',
      'This order already has an after-purchase request. Follow it under Disputes.',
    ),
    'USE_POST_RELEASE_CLAIM' => tr(
      'Đơn đã hoàn tất. Hãy dùng nút Báo lỗi sau mua trong trang đơn hàng.',
      'The order is complete. Use Report after purchase on the order page.',
    ),
    'INSUFFICIENT_CREDITS' => tr(
      'Không đủ AI Credit cho lần này. Credit được cấp lại vào kỳ tới.',
      'Not enough AI Credit for this run. Credit renews next period.',
    ),
    'COST_CHANGED' => tr(
      'Số Credit cần dùng vừa thay đổi, hãy xác nhận lại.',
      'The Credit cost just changed, please confirm again.',
    ),
    'CHAT_BLOCKED' => tr(
      'Không thể gửi tin nhắn trong cuộc trò chuyện này.',
      'You cannot send messages in this conversation.',
    ),
    'ACCOUNT_DELETION_PENDING' => tr(
      'Tài khoản đang chờ xoá nên không đăng nhập được. Liên hệ hỗ trợ nếu đây là nhầm lẫn.',
      'The account is pending deletion and cannot sign in. Contact support if this is a mistake.',
    ),
    'DELETION_EMAIL_MISMATCH' => tr(
      'Thông tin xác nhận không khớp với tài khoản.',
      'The confirmation does not match the account.',
    ),
    'STAFF_ACCOUNT' => tr(
      'Tài khoản nhân sự không tự xoá được. Hãy liên hệ quản trị viên.',
      'Staff accounts cannot delete themselves. Contact an admin.',
    ),
    'TERMS_VERSION_INVALID' => tr(
      'Điều khoản vừa được cập nhật. Hãy đọc lại rồi đồng ý.',
      'The terms were just updated. Read them again, then agree.',
    ),
    _ => switch (status) {
      400 =>
        server.isNotEmpty
            ? server
            : tr('Dữ liệu chưa hợp lệ.', 'The data is not valid.'),
      401 => tr(
        'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
        'Your session expired. Please sign in again.',
      ),
      403 => tr(
        'Bạn không có quyền thực hiện thao tác này.',
        'You are not allowed to do this.',
      ),
      404 => tr('Không tìm thấy dữ liệu.', 'Not found.'),
      409 =>
        server.isNotEmpty
            ? server
            : tr(
                'Dữ liệu đã tồn tại hoặc vừa thay đổi.',
                'This already exists or just changed.',
              ),
      429 => tr(
        'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.',
        'Too many tries. Please try again later.',
      ),
      _ => _busy,
    },
  };

  @override
  String toString() => 'ApiException($status, $code)';
}
