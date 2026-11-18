import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_config.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/providers/core_providers.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/data/kyc_repository.dart';
import 'package:freelance_digital_mobile/features/account_settings/providers/kyc_providers.dart';
import 'package:freelance_digital_mobile/shared/media/pick_image.dart';
import 'package:image_picker/image_picker.dart';

import 'support/api_fakes.dart';

class FakeKyc implements KycRepository {
  FakeKyc([this.current]);
  KycSubmission? current;
  final calls = <String>[];
  KycSubmitRequest? submitted;

  @override
  Future<KycSubmission?> own() async {
    calls.add('own');
    return current;
  }

  @override
  Future<KycChallenge> startChallenge() async {
    calls.add('challenge');
    return (
      id: 'ch-1',
      code: 'ABC234',
      expiresAt: DateTime.now().add(const Duration(minutes: 10)),
    );
  }

  @override
  Future<void> uploadSelfie(String challengeId, List<int> bytes) async =>
      calls.add('selfie:$challengeId');

  @override
  Future<void> submit(KycSubmitRequest request) async {
    calls.add('submit');
    submitted = request;
    current = (
      status: 'pending',
      submittedAt: DateTime.now(),
      rejectCode: null,
      rejectReason: null,
      verifiedName: null,
      cooldownUntil: null,
    );
  }
}

class Picker {
  final calls = <String>[];
  Future<PickedImage?> call(
    ImageSource source, {
    CameraDevice camera = CameraDevice.rear,
  }) async {
    calls.add('${source.name}:${camera.name}');
    return (bytes: [1, 2, 3], name: 'photo.jpg');
  }
}

KycSubmission state(
  String status, {
  String? code,
  String? reason,
  String? name,
}) => (
  status: status,
  submittedAt: DateTime.utc(2026, 11, 1),
  rejectCode: code,
  rejectReason: reason,
  verifiedName: name,
  cooldownUntil: null,
);

Future<(FakeKyc, Picker)> openKyc(
  WidgetTester tester, [
  KycSubmission? current,
]) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final fake = FakeKyc(current);
  final picker = Picker();
  final router = createAppRouter(initialLocation: RouteNames.profileKyc);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        kycRepositoryProvider.overrideWithValue(fake),
        pickImageProvider.overrideWithValue(picker.call),
        appConfigProvider.overrideWithValue(
          const AppConfig(
            apiOrigin: 'https://gateway.example',
            privyAppId: '',
            privyClientId: '',
            reownProjectId: '',
          ),
        ),
      ],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return (fake, picker);
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> agree(WidgetTester tester) =>
    tap(tester, find.text('Đồng ý và tiếp tục'));

Future<void> type(WidgetTester tester, String key, String text) async {
  final field = find.byKey(Key('kyc-$key'));
  await tester.ensureVisible(field);
  await tester.enterText(field, text);
  await tester.pumpAndSettle();
}

void main() {
  test('doc_numbers_follow_the_server_rules', () {
    expect(KycDocType.cccd.validNumber('0123 4567 8901'), isTrue);
    expect(KycDocType.cccd.validNumber('123456789'), isFalse);
    expect(KycDocType.cmnd.validNumber('123456789'), isTrue);
    expect(KycDocType.passport.validNumber('b1234567'), isTrue);
    expect(cleanDocNumber(' b12 345 '), 'B12345');
  });

  test('api_submit_is_multipart_with_declared_fields', () async {
    final (api, adapter) = client(
      (r) => r.path == '/profiles/me/kyc' && r.method == 'GET'
          ? json(404, failure('KYC_NOT_FOUND'))
          : json(
              200,
              ok({
                'challenge_id': 'ch-1',
                'code': 'ABC234',
                'expires_at': '2030-01-01T00:00:00Z',
              }),
            ),
      FakeTokens('t'),
    );
    final repo = ApiKycRepository(api);
    expect(await repo.own(), isNull); // never submitted
    final ch = await repo.startChallenge();
    expect(ch.code, 'ABC234');
    expect(adapter.requests[1].data, {'consent_version': kycConsentVersion});
    await repo.uploadSelfie('ch-1', [1]);
    expect(adapter.requests[2].path, '/profiles/me/kyc/challenge/ch-1/selfie');
    expect((adapter.requests[2].data as FormData).files.single.key, 'selfie');
    await repo.submit(
      KycSubmitRequest(
        doc: KycDocType.cccd,
        name: 'Nguyễn Văn A',
        dob: DateTime(1999, 2, 3),
        number: '0123 4567 8901',
        expiry: null,
        challengeId: 'ch-1',
        front: [1],
        back: [2],
      ),
    );
    final form = adapter.requests[3].data as FormData;
    expect(adapter.requests[3].path, '/profiles/me/kyc');
    expect(Map.fromEntries(form.fields), {
      'doc_type': 'cccd',
      'declared_name': 'Nguyễn Văn A',
      'declared_dob': '1999-02-03',
      'declared_number': '012345678901',
      'declared_no_expiry': 'true',
      'challenge_id': 'ch-1',
    });
    expect([for (final f in form.files) f.key], ['front', 'back']);
  });

  testWidgets('never_submitted_shows_form', (tester) async {
    await openKyc(tester);
    expect(find.text('Loại giấy tờ tùy thân'), findsOneWidget);
    expect(find.byKey(const Key('kyc-name')), findsOneWidget);
    expect(find.byKey(const Key('kyc-number')), findsOneWidget);
  });

  testWidgets('pending_state_hides_form', (tester) async {
    await openKyc(tester, state('pending'));
    expect(find.text('Hồ sơ đang chờ duyệt'), findsOneWidget);
    expect(find.text('Loại giấy tờ tùy thân'), findsNothing);
  });

  testWidgets('approved_state_shows_verified_name', (tester) async {
    await openKyc(tester, state('approved', name: 'NGUYỄN VĂN A'));
    expect(find.text('Đã xác minh danh tính'), findsOneWidget);
    expect(find.text('NGUYỄN VĂN A'), findsOneWidget);
  });

  testWidgets('rejected_state_shows_reason_and_form', (tester) async {
    await openKyc(
      tester,
      state('rejected', code: 'blurry', reason: 'Chụp lại mặt sau'),
    );
    expect(find.text('Hồ sơ bị từ chối'), findsOneWidget);
    expect(find.text('Ảnh bị mờ hoặc không đọc được.'), findsOneWidget);
    expect(find.text('Chụp lại mặt sau'), findsOneWidget);
    expect(find.text('Loại giấy tờ tùy thân'), findsOneWidget);
  });

  testWidgets('passport_needs_no_back', (tester) async {
    await openKyc(tester);
    await tap(tester, find.text('Hộ chiếu'));
    expect(find.text('Mặt sau'), findsNothing);
    expect(find.text('Trang thông tin'), findsOneWidget);
  });

  testWidgets('consent_required_before_selfie', (tester) async {
    final (fake, picker) = await openKyc(tester);
    await tap(tester, find.text('Chụp chân dung'));
    expect(
      find.text('Hãy đồng ý điều khoản trước khi chụp chân dung.'),
      findsOneWidget,
    );
    expect(fake.calls, isNot(contains('challenge')));
    expect(picker.calls, isEmpty);
  });

  testWidgets('form_validates_before_submit', (tester) async {
    final (fake, _) = await openKyc(tester);
    await type(tester, 'number', '123');
    await tap(tester, find.text('Gửi xác minh'));
    expect(find.text('Nhập họ tên như trên giấy tờ.'), findsOneWidget);
    expect(find.text('Số CCCD gồm 12 chữ số.'), findsOneWidget);
    expect(
      find.text('Vui lòng chụp đủ ảnh giấy tờ và chân dung.'),
      findsOneWidget,
    );
    expect(fake.calls, isNot(contains('submit')));
  });

  testWidgets('submit_sends_challenge_then_multipart', (tester) async {
    final (fake, picker) = await openKyc(tester);
    await type(tester, 'name', 'Nguyễn Văn A');
    await type(tester, 'dob', '03/02/1999');
    await type(tester, 'number', '012345678901');
    await tap(tester, find.text('Không thời hạn'));
    for (final side in ['Mặt trước', 'Mặt sau']) {
      await tap(tester, find.text(side));
      if (side == 'Mặt trước') await agree(tester);
      await tap(tester, find.text('Chọn từ thư viện'));
    }
    await tap(tester, find.byKey(const Key('kyc-consent')));
    await tap(tester, find.text('Chụp chân dung'));
    expect(find.text('ABC234'), findsOneWidget);
    await tap(tester, find.text('Mở camera'));
    expect(picker.calls.last, 'camera:front');
    expect(fake.calls, containsAllInOrder(['challenge', 'selfie:ch-1']));
    await tap(tester, find.text('Gửi xác minh'));
    final sent = fake.submitted!;
    expect(sent.doc, KycDocType.cccd);
    expect(sent.dob, DateTime(1999, 2, 3));
    expect(sent.expiry, isNull);
    expect(sent.challengeId, 'ch-1');
    expect(sent.back, isNotNull);
    expect(find.text('Hồ sơ đang chờ duyệt'), findsOneWidget);
  });

  testWidgets('expired_challenge_asks_for_a_new_selfie', (tester) async {
    final (fake, _) = await openKyc(tester);
    expect(
      ApiException.fromResponse(400, failure('KYC_CHALLENGE_INVALID')).message,
      'Mã chụp ảnh đã hết hạn. Hãy chụp lại với mã mới.',
    );
    expect(fake.calls, ['own']);
  });
}
