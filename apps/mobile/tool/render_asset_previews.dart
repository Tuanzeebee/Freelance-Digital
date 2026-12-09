// Run: flutter test --no-pub tool/render_asset_previews.dart
// Renders the product page's published-preview section (PE-1/PE-2) at the
// reference width into ../../output/mobile-previews/. Network images cannot
// load in tests, so pages show their loading state: this checks titles,
// frames, counters and notes, not page pixels.
import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/asset_preview_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/presentation/widgets/asset_preview_pages.dart';
import 'package:freelance_digital_mobile/features/marketplace/providers/asset_preview_providers.dart';

import 'preview_fonts.dart';

class _Waiting implements AssetPreviewRepository {
  @override
  Future<List<PublishedPreview>> published(String assetId) async => [
    PublishedPreview(
      id: 'pdf',
      kind: PreviewKind.pdf,
      pages: [for (var n = 1; n <= 2; n++) (n: n, w: 1600, h: 2263)],
    ),
    PublishedPreview(
      id: 'deck',
      kind: PreviewKind.office,
      pages: [for (var n = 1; n <= 4; n++) (n: n, w: 1600, h: 900)],
    ),
  ];

  @override
  Future<String> session(String assetId, String previewId) =>
      Completer<String>().future;

  @override
  String pageUrl(String assetId, String previewId, int n, String key) => '';
}

void main() {
  testWidgets('render asset previews', (tester) async {
    await loadAppFonts(tester);
    await tester.runAsync(
      () => (FontLoader(
        'MaterialIcons',
      )..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'))).load(),
    );
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(393, 1100);
    addTearDown(tester.view.reset);
    final capture = GlobalKey();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          assetPreviewRepositoryProvider.overrideWithValue(_Waiting()),
        ],
        child: RepaintBoundary(
          key: capture,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: AppTheme.light(),
            home: Scaffold(
              backgroundColor: AppColors.surface,
              body: const SingleChildScrollView(
                padding: EdgeInsets.fromLTRB(18, 24, 18, 24),
                child: AssetPreviewPages(assetId: 'a1'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    final boundary =
        capture.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    await tester.runAsync(() async {
      final image = await boundary.toImage(pixelRatio: 2);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      final file = File('../../output/mobile-previews/asset-previews.png');
      await file.parent.create(recursive: true);
      await file.writeAsBytes(bytes!.buffer.asUint8List());
      image.dispose();
    });
  });
}
