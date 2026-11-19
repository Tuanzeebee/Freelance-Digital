import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';

Map<String, Object?> envelope(Map<String, Object?> error, {String? id}) => {
  'success': false,
  'data': null,
  'error': error,
  'meta': {'timestamp': '2026-11-12T00:00:00Z', 'request_id': ?id},
};

void main() {
  test('purchase_claim_and_limit_codes_have_vietnamese_copy', () {
    const generic = {
      'Dữ liệu chưa hợp lệ.',
      'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
      'Bạn không có quyền thực hiện thao tác này.',
      'Không tìm thấy dữ liệu.',
      'Dữ liệu đã tồn tại hoặc vừa thay đổi.',
      'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.',
      'Prova đang bận. Vui lòng thử lại sau.',
    };
    for (final code in const [
      'PROJECT_LIMIT_REACHED',
      'LICENSE_SOLD_OUT',
      'ALREADY_PURCHASED',
      'OFFER_UNAVAILABLE',
      'ORDER_OPEN',
      'RAIL_UNAVAILABLE',
      'SELF_PURCHASE',
      'CLAIM_WINDOW_CLOSED',
      'CLAIM_WINDOW_OVER',
      'NO_HOLDBACK',
      'ALREADY_CLAIMED',
      'USE_POST_RELEASE_CLAIM',
      'INSUFFICIENT_CREDITS',
      'COST_CHANGED',
      'CHAT_BLOCKED',
      'ACCOUNT_DELETION_PENDING',
      'TERMS_VERSION_INVALID',
    ]) {
      final message = ApiException.of(409, code).message;
      expect(generic, isNot(contains(message)), reason: code);
      expect(message.toLowerCase(), isNot(contains('nâng cấp')), reason: code);
    }
  });

  test('project_limit_shows_active_of_limit', () {
    final e = ApiException.fromResponse(
      403,
      envelope({
        'code': 'PROJECT_LIMIT_REACHED',
        'details': {'limit': 7, 'active': 7},
      }),
    );
    expect(e.message, contains('7/7'));
    expect(e.details['limit'], 7);
  });

  test('maps_known_code', () {
    final e = ApiException.fromResponse(400, envelope({'code': 'OTP_INVALID'}));
    expect(e.code, 'OTP_INVALID');
    expect(e.status, 400);
    expect(e.message, 'Mã xác thực không đúng hoặc đã hết hạn.');
  });

  test('uses_server_message_for_validation', () {
    final e = ApiException.fromResponse(
      400,
      envelope({'code': 'VALIDATION_ERROR', 'message': 'title too long'}),
    );
    expect(e.message, 'title too long');
    final empty = ApiException.fromResponse(
      400,
      envelope({'code': 'VALIDATION_ERROR'}),
    );
    expect(empty.message, 'Dữ liệu chưa hợp lệ.');
  });

  test('maps_status_fallbacks', () {
    String msg(int status) =>
        ApiException.fromResponse(status, envelope({'code': 'X'})).message;
    expect(msg(401), 'Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    expect(msg(403), 'Bạn không có quyền thực hiện thao tác này.');
    expect(msg(404), 'Không tìm thấy dữ liệu.');
    expect(msg(409), 'Dữ liệu đã tồn tại hoặc vừa thay đổi.');
    expect(msg(429), 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.');
    expect(msg(503), 'Prova đang bận. Vui lòng thử lại sau.');
  });

  test('reads_request_id', () {
    final e = ApiException.fromResponse(
      404,
      envelope({'code': 'NOT_FOUND'}, id: 'r-1'),
    );
    expect(e.requestId, 'r-1');
    expect(e.isUnauthorized, isFalse);
    expect(
      ApiException.fromResponse(401, envelope({'code': 'X'})).isUnauthorized,
      isTrue,
    );
  });

  test('non_json_body_maps_to_server_error', () {
    final e = ApiException.fromResponse(502, '<html>bad gateway</html>');
    expect(e.code, 'HTTP_502');
    expect(e.status, 502);
    expect(e.message, 'Prova đang bận. Vui lòng thử lại sau.');
  });

  test('network_constant', () {
    expect(ApiException.network.status, 0);
    expect(ApiException.network.code, 'NETWORK');
  });
}
