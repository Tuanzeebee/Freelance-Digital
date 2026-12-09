import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_draft.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';

import 'english_core_test.dart' show openEnglish, screenText;
import 'support/prefs_fakes.dart';

final _bannedEnglish = RegExp(
  r'escrow|\bNFT\b|on-chain|crypto',
  caseSensitive: false,
);

void main() {
  setUp(() async {
    useMemoryPrefs();
    await AppPrefs.setLang(AppLangChoice.en);
  });
  tearDown(() => AppPrefs.debugReset());

  testWidgets('job list reads in English', (tester) async {
    await openEnglish(tester, RouteNames.jobList);
    expect(find.text('Job list'), findsOneWidget);
    expect(find.text('Danh sách Job'), findsNothing);
  });

  testWidgets('applied jobs read in English', (tester) async {
    await openEnglish(tester, RouteNames.jobApplications);
    expect(find.text('Jobs I applied to'), findsOneWidget);
    expect(find.byTooltip('Back'), findsOneWidget);
  });

  testWidgets('contract tabs read in English', (tester) async {
    await openEnglish(tester, RouteNames.jobContracts);
    expect(find.text('I am the client'), findsOneWidget);
    expect(find.text('I am the freelancer'), findsOneWidget);
  });

  test('enum labels and form errors follow the language', () async {
    expect(JobLevel.expert.label, 'Expert');
    expect(JobCategory.marketing.label, 'Marketing');
    await AppPrefs.setLang(AppLangChoice.vi);
    expect(JobLevel.expert.label, 'Chuyên gia');
    await AppPrefs.setLang(AppLangChoice.en);
    final errors = const JobDraft().validate(DateTime(2026, 12, 9));
    expect(errors['category'], 'Pick a category');
  });

  test('English strings in jobs and contracts avoid escrow and crypto words '
      '(Play build, ADR-055)', () {
    // Scans the code, not a screen: preview demo jobs are user content.
    final english = RegExp(r"tr\(\s*'[^']*',\s*'([^']*)'");
    final hits = <String>[];
    var seen = 0;
    for (final dir in ['lib/features/jobs', 'lib/features/contracts']) {
      for (final f in Directory(dir).listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart')) continue;
        for (final m in english.allMatches(f.readAsStringSync())) {
          seen++;
          if (_bannedEnglish.hasMatch(m.group(1)!)) hits.add(m.group(1)!);
        }
      }
    }
    expect(seen, greaterThan(300));
    expect(hits, isEmpty);
  });

  for (final location in [
    RouteNames.jobList,
    RouteNames.jobApplications,
    RouteNames.jobContracts,
    RouteNames.jobRecommendations,
    RouteNames.jobManage,
  ]) {
    testWidgets('Play build in English opens $location', (tester) async {
      await openEnglish(tester, location, store: true);
      expect(tester.takeException(), isNull);
      expect(screenText(tester), isNot(contains('Danh sách Job')));
    });
  }
}
