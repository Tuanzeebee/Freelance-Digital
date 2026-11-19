import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/inbox/data/inbox_preview.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/project/presentation/project_detail_screen.dart';
import 'package:go_router/go_router.dart';

import 'support/api_fakes.dart';

final _asset = MarketAsset(
  id: '7f1c0000-0000-4000-8000-000000000001',
  title: 'Dashboard Admin Template',
  kind: AssetKind.templateWeb,
  license: AssetLicense.commercial,
  priceVnd: 890000,
  tags: const ['React'],
  seller: 'Pixel Hub',
  sellerId: 'seller-1',
  listedAt: DateTime(2026, 11, 7),
);

void main() {
  testWidgets('messaging the seller opens a real conversation with them', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final (api, adapter) = client(
      (r) => switch ((r.method, r.path)) {
        ('POST', '/chat/conversations') => json(201, ok({'id': 'c9'})),
        ('GET', '/chat/conversations/c9') => json(
          200,
          ok({
            'id': 'c9',
            'peer': {'id': 'seller-1', 'name': 'Pixel Hub'},
            'unread': 0,
            'archived': false,
            'updated_at': '2026-11-19T03:00:00Z',
          }),
        ),
        _ => json(200, ok(<Object>[])),
      },
      FakeTokens('t'),
    );
    final inbox = ApiInbox(api);
    addTearDown(inbox.dispose);
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => ProjectDetailScreen(asset: _asset, inbox: inbox),
        ),
        GoRoute(
          path: RouteNames.chatThread,
          builder: (_, state) =>
              Text('chat ${state.pathParameters['conversationId']}'),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Nhắn tin'));
    await tester.pumpAndSettle();

    final open = adapter.requests.firstWhere(
      (r) => r.method == 'POST' && r.path == '/chat/conversations',
    );
    final body = open.data is String
        ? jsonDecode(open.data as String)
        : open.data;
    expect(body, {'peer_id': 'seller-1'});
    expect(find.text('chat c9'), findsOneWidget);
  });
}
