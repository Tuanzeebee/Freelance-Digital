import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/data/totp_repository.dart';
import 'package:freelance_digital_mobile/features/account_settings/providers/totp_providers.dart';

import 'support/api_fakes.dart';

/// 1×1 transparent PNG.
const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

class FakeTotp implements TotpRepository {
  FakeTotp({this.enabled = false});
  bool enabled;
  int remaining = 10;
  final calls = <String>[];
  String good = '123456';

  void _check(String code) {
    if (code != good) {
      throw const ApiException(
        status: 400,
        code: 'MFA_INVALID_CODE',
        message: 'Mã xác thực hai bước không đúng.',
      );
    }
  }

  @override
  Future<TotpStatus> status() async {
    calls.add('status');
    return (
      enabled: enabled,
      enabledAt: enabled ? DateTime.utc(2026, 11, 1) : null,
      recoveryCodesRemaining: remaining,
    );
  }

  @override
  Future<TotpSetup> setup() async {
    calls.add('setup');
    return (
      otpauthUrl:
          'otpauth://totp/Prova:vy?secret=JBSWY3DPEHPK3PXP&issuer=Prova',
      qrPngBase64: png,
    );
  }

  @override
  Future<List<String>> confirm(String code) async {
    calls.add('confirm:$code');
    _check(code);
    enabled = true;
    return ['aaaa-1111', 'bbbb-2222'];
  }

  @override
  Future<List<String>> regenerateRecoveryCodes(String code) async {
    calls.add('regenerate:$code');
    _check(code);
    return ['cccc-3333'];
  }

  @override
  Future<void> disable(String code) async {
    calls.add('disable:$code');
    _check(code);
    enabled = false;
  }
}

Future<FakeTotp> openTotp(WidgetTester tester, FakeTotp fake) async {
  tester.view.physicalSize = const Size(393, 852);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: RouteNames.profileTotp);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [totpRepositoryProvider.overrideWithValue(fake)],
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return fake;
}

Future<void> tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  test('api_paths_match_web_twofa', () async {
    final (api, adapter) = client(
      (r) => json(
        200,
        ok(switch (r.path) {
          '/auth/2fa' when r.method == 'GET' => {
            'enabled': true,
            'enabled_at': '2026-11-01T00:00:00Z',
            'recovery_codes_remaining': 7,
          },
          '/auth/2fa/setup' => {
            'otpauth_url': 'otpauth://x',
            'qr_png_base64': png,
          },
          '/auth/2fa/confirm' => {
            'enabled': true,
            'recovery_codes': ['a'],
          },
          '/auth/2fa/recovery-codes' => {
            'recovery_codes': ['b'],
          },
          _ => {},
        }),
      ),
      FakeTokens('t'),
    );
    final repo = ApiTotpRepository(api);
    expect((await repo.status()).recoveryCodesRemaining, 7);
    expect((await repo.setup()).otpauthUrl, 'otpauth://x');
    expect(await repo.confirm('111111'), ['a']);
    expect(await repo.regenerateRecoveryCodes('222222'), ['b']);
    await repo.disable('333333');
    expect(
      [for (final r in adapter.requests) '${r.method} ${r.path}'],
      [
        'GET /auth/2fa',
        'POST /auth/2fa/setup',
        'POST /auth/2fa/confirm',
        'POST /auth/2fa/recovery-codes',
        'DELETE /auth/2fa',
      ],
    );
    expect(adapter.requests[2].data, {'code': '111111'});
    expect(adapter.requests[4].data, {'code': '333333'});
  });

  testWidgets('disabled_status_starts_setup_once', (tester) async {
    final fake = await openTotp(tester, FakeTotp());
    expect(fake.calls.where((c) => c == 'setup'), hasLength(1));
    expect(find.text('JBSWY3DPEHPK3PXP'), findsOneWidget);
    expect(find.byType(Image), findsWidgets);
    await tap(tester, find.byTooltip('Sao chép khóa'));
    expect(find.text('Đã sao chép khóa bí mật.'), findsOneWidget);
    // Rebuilds do not ask the backend for a new secret.
    await tester.enterText(find.byKey(const Key('account-totp-code')), '12');
    await tester.pumpAndSettle();
    expect(fake.calls.where((c) => c == 'setup'), hasLength(1));
  });

  testWidgets('confirm_shows_recovery_codes_once', (tester) async {
    final fake = await openTotp(tester, FakeTotp());
    await tester.enterText(
      find.byKey(const Key('account-totp-code')),
      '123456',
    );
    await tap(tester, find.text('Xác nhận và kích hoạt'));
    expect(fake.calls, contains('confirm:123456'));
    expect(find.text('aaaa-1111'), findsOneWidget);
    expect(find.text('bbbb-2222'), findsOneWidget);
    await tap(tester, find.text('Tôi đã lưu mã'));
    expect(find.text('aaaa-1111'), findsNothing);
    expect(find.text('2FA đang bật'), findsOneWidget);
  });

  testWidgets('wrong_code_is_reported', (tester) async {
    await openTotp(tester, FakeTotp());
    await tester.enterText(
      find.byKey(const Key('account-totp-code')),
      '000000',
    );
    await tap(tester, find.text('Xác nhận và kích hoạt'));
    expect(find.text('Mã xác thực hai bước không đúng.'), findsOneWidget);
  });

  testWidgets('enabled_status_shows_remaining_codes', (tester) async {
    final fake = await openTotp(tester, FakeTotp(enabled: true)..remaining = 3);
    expect(find.text('2FA đang bật'), findsOneWidget);
    expect(find.text('Còn 3 mã khôi phục'), findsOneWidget);
    expect(fake.calls, isNot(contains('setup')));
  });

  testWidgets('regenerate_needs_code_and_shows_new_codes', (tester) async {
    final fake = await openTotp(tester, FakeTotp(enabled: true));
    await tap(tester, find.text('Tạo lại mã khôi phục'));
    await tester.enterText(
      find.byKey(const Key('account-totp-dialog-code')),
      '123456',
    );
    await tap(tester, find.text('Xác nhận'));
    expect(fake.calls, contains('regenerate:123456'));
    expect(find.text('cccc-3333'), findsOneWidget);
  });

  testWidgets('disable_needs_code', (tester) async {
    final fake = await openTotp(tester, FakeTotp(enabled: true));
    await tap(tester, find.text('Tắt 2FA'));
    await tester.enterText(
      find.byKey(const Key('account-totp-dialog-code')),
      '123456',
    );
    await tap(tester, find.text('Xác nhận'));
    expect(fake.calls, contains('disable:123456'));
    expect(find.text('Xác nhận và kích hoạt'), findsOneWidget);
  });

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          SystemChannels.platform,
          (call) async => null,
        );
  });
}
