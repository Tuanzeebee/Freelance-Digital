import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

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
}
