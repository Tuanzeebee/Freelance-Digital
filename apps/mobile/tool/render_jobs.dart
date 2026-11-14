// Run: flutter test --no-pub tool/render_jobs.dart
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_typography.dart';
import 'package:freelance_digital_mobile/features/inbox/data/inbox_preview.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/ai_matching_screen.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/create_job_screen.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/job_application_screen.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/job_list_screen.dart';

import 'preview_fonts.dart';

void main() {
  testWidgets('Render reference screens for visual inspection', (tester) async {
    await loadAppFonts(tester);
    debugPrint('Preview font loaded');
    final iconBytes = await tester.runAsync(
      () => rootBundle.load('fonts/MaterialIcons-Regular.otf'),
    );
    await tester.runAsync(() async {
      // Material glyphs are not automatically loaded by Flutter widget tests.
      final icons = FontLoader('MaterialIcons');
      icons.addFont(Future.value(iconBytes!));
      await icons.load();
      final lucide = FontLoader('LucideHome')
        ..addFont(rootBundle.load('assets/fonts/LucideHome.ttf'));
      await lucide.load();
    });
    debugPrint('Preview icons loaded');
    tester.view.physicalSize = const Size(384, 892);
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 48);
    addTearDown(tester.view.reset);
    final inbox = InboxPreview();
    addTearDown(inbox.dispose);
    final screens = <(String, Widget)>[
      ('create-job', const CreateJobScreen()),
      ('ai-matching', const AiMatchingScreen()),
      ('jobs', JobListScreen(inbox: inbox)),
      ('application', const JobApplicationScreen(jobId: 'staking')),
    ];
    for (final (name, screen) in screens) {
      final key = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          // The demo repositories (no backend configured).
          child: ProviderScope(
            child: MaterialApp(
              key: ValueKey(name),
              debugShowCheckedModeBanner: false,
              theme: ThemeData(
                colorScheme: ColorScheme.fromSeed(
                  seedColor: const Color(0xFF005BFF),
                  primary: const Color(0xFF005BFF),
                ),
                useMaterial3: true,
                fontFamily: AppTypography.sans,
              ),
              home: screen,
            ),
          ),
        ),
      );
      debugPrint('Preview mounted: $name');
      await tester.runAsync(
        () => precacheImage(
          const AssetImage('assets/images/jobs_reference.png'),
          key.currentContext!,
        ),
      );
      await tester.pumpAndSettle();
      debugPrint('Preview settled: $name');
      expect(tester.takeException(), isNull);
      final boundary =
          key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final file = File('../../docs/ui/jobs-preview/$name.png');
      await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        image.dispose();
      });
    }
  });
}
