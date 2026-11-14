import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/account_settings/data/payout_repository.dart';

import 'support/api_fakes.dart';

void main() {
  test('NAPAS name drops Vietnamese marks and upper-cases', () {
    expect(napasName('  Nguyễn  Văn Đức '), 'NGUYEN VAN DUC');
    expect(validatePayout('970436', '0123 4567', 'Trần Thị Bé'), isNull);
    expect(validatePayout('', '01234567', 'AN'), 'Chọn ngân hàng.');
    expect(validatePayout('970436', '123', 'AN'), contains('6–19'));
    expect(validatePayout('970436', '01234567', 'An@'), isNotNull);
  });

  test(
    'ApiPayoutRepository reads the bank account and saves a new one',
    () async {
      final (api, adapter) = client(
        (r) => json(
          r.method == 'GET' ? 200 : 201,
          ok(
            r.method == 'GET'
                ? {
                    'items': [
                      {'id': 'w', 'kind': 'EVM', 'wallet_address': '0xabc'},
                      {
                        'id': 'b',
                        'kind': 'BANK',
                        'bank_bin': '970436',
                        'account_number_last4': '4567',
                        'account_name': 'AN',
                      },
                    ],
                  }
                : {
                    'id': 'b2',
                    'kind': 'BANK',
                    'bank_bin': '970422',
                    'account_number_last4': '9999',
                    'account_name': 'NGUYEN AN',
                  },
          ),
        ),
        FakeTokens('t'),
      );
      final repo = ApiPayoutRepository(api);
      final bank = await repo.bank();
      expect(bank?.id, 'b');
      expect(bank?.last4, '4567');
      final saved = await repo.setBank('970422', '0801 9999', 'Nguyễn An');
      expect(saved.last4, '9999');
      expect(adapter.requests.last.data, {
        'kind': 'BANK',
        'bank_bin': '970422',
        'account_number': '08019999',
        'account_name': 'NGUYEN AN',
      });
    },
  );

  testWidgets('payout screen saves and shows the masked account', (
    tester,
  ) async {
    final router = createAppRouter(initialLocation: RouteNames.profilePayout);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(child: MaterialApp.router(routerConfig: router)),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lưu tài khoản'));
    await tester.pumpAndSettle();
    expect(find.text('Chọn ngân hàng.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('payout-bank')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Vietcombank').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('payout-number')), '01234567');
    await tester.enterText(find.byKey(const Key('payout-name')), 'Trần Bé');
    await tester.tap(find.text('Lưu tài khoản'));
    await tester.pumpAndSettle();
    expect(find.text('•••• 4567'), findsOneWidget);
    expect(find.text('TRAN BE'), findsOneWidget);
    await tester.tap(find.text('Gỡ'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Gỡ'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('payout-number')), findsOneWidget);
  });
}
