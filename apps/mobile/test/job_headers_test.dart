import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_navigation_header.dart';
import 'package:go_router/go_router.dart';

import 'support/jobs_scope.dart';

void main() {
  // Owner 13/11: these headers show only Back and the wordmark, no bell and
  // no (sample) avatar.
  for (final route in [
    RouteNames.jobRecommendations,
    RouteNames.jobApplications,
    RouteNames.jobManage,
  ]) {
    testWidgets('no_bell_or_avatar_on_$route', (tester) async {
      await openJobsApp(tester, route, jobs: RecordingJobs());
      expect(find.byTooltip('Thông báo'), findsNothing);
      expect(find.byTooltip('Hồ sơ cá nhân'), findsNothing);
    });
  }

  String where(GoRouter router) =>
      router.routerDelegate.currentConfiguration.uri.path;

  testWidgets('job applications has Back', (tester) async {
    final router = await openJobsApp(
      tester,
      RouteNames.jobs,
      jobs: RecordingJobs(),
    );
    router.push(RouteNames.jobApplications);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(where(router), RouteNames.jobs);
  });

  testWidgets('job applications Back without history goes to Jobs', (
    tester,
  ) async {
    final router = await openJobsApp(
      tester,
      RouteNames.jobApplications,
      jobs: RecordingJobs(),
    );
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(where(router), RouteNames.jobs);
  });

  testWidgets('job list has Back and no tab header', (tester) async {
    await openJobsApp(tester, RouteNames.jobList, jobs: RecordingJobs());
    expect(find.byType(ProvaTabAppBar), findsNothing);
    expect(find.byTooltip('Quay lại'), findsOneWidget);
  });

  testWidgets('job list Back without history goes to Jobs', (tester) async {
    final router = await openJobsApp(
      tester,
      RouteNames.jobList,
      jobs: RecordingJobs(),
    );
    await tester.tap(find.byTooltip('Quay lại'));
    await tester.pumpAndSettle();
    expect(where(router), RouteNames.jobs);
  });
}
