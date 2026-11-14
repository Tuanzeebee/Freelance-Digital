import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';

import 'support/jobs_scope.dart';

RecordingJobs _jobs() => RecordingJobs()
  ..mine = [
    mineOf('sent', title: 'Logo quán cà phê'),
    mineOf('re', title: 'Landing page studio', reconfirm: 2),
    mineOf('no', title: 'Banner Tết', rejected: true),
    mineOf('out', title: 'Video giới thiệu', status: 'withdrawn'),
    mineOf('deal', title: 'Ứng dụng đặt bàn', contract: true),
  ]
  ..invites = [
    (
      invitation: Invitation(
        id: 'inv-1',
        jobId: 'job-inv',
        freelancerId: 'me',
        message: 'Mời bạn xem job này.',
        createdAt: DateTime.utc(2026, 11, 12),
      ),
      jobTitle: 'Thiết kế menu',
      jobStatus: JobStatus.open,
    ),
  ];

Finder _chip(String label) => find.widgetWithText(TextButton, label);

void main() {
  testWidgets('filters_follow_proposal_states', (tester) async {
    await openJobsApp(tester, RouteNames.jobApplications, jobs: _jobs());
    for (final label in [
      'Tất cả (5)',
      'Đã gửi (1)',
      'Cần xác nhận lại (1)',
      'Đã từ chối (1)',
      'Đã rút (1)',
      'Có hợp đồng (1)',
      'Lời mời (1)',
    ]) {
      expect(_chip(label), findsOneWidget, reason: label);
    }
    // A proposal waiting for reconfirmation opens first (web D13).
    expect(find.text('Landing page studio'), findsOneWidget);
    expect(find.text('Logo quán cà phê'), findsNothing);
    await tapOn(tester, _chip('Tất cả (5)'));
    expect(find.text('Logo quán cà phê'), findsOneWidget);
    await tapOn(tester, _chip('Có hợp đồng (1)'));
    expect(find.text('Ứng dụng đặt bàn'), findsOneWidget);
    expect(find.text('Hủy ứng tuyển'), findsNothing);
  });

  testWidgets('withdraw_calls_api_and_updates', (tester) async {
    final jobs = _jobs();
    await openJobsApp(tester, RouteNames.jobApplications, jobs: jobs);
    await tapOn(tester, _chip('Đã gửi (1)'));
    await tapOn(tester, find.text('Hủy ứng tuyển'));
    await tapOn(tester, find.text('Xác nhận hủy'));
    expect(jobs.calls, contains('withdraw sent'));
    expect(_chip('Đã rút (2)'), findsOneWidget);
    expect(find.text('Đã rút đề xuất.'), findsOneWidget);
  });

  testWidgets('reconfirm_sends_revision_price_days', (tester) async {
    final jobs = _jobs()
      ..revisionsOf['job-re'] = [
        (
          revision: 2,
          changed: {
            'description': ['cũ', 'mới'],
            'deadline': ['2030-01-01', '2030-02-01'],
          },
          important: true,
          createdAt: DateTime.utc(2026, 11, 5),
        ),
        (
          revision: 1,
          changed: {
            'title': ['a', 'b'],
          },
          important: false,
          createdAt: DateTime.utc(2026, 10, 20),
        ),
      ];
    await openJobsApp(tester, RouteNames.jobApplications, jobs: jobs);
    await tapOn(tester, find.text('Xác nhận lại'));
    // Only the edits after my proposal, by field name.
    expect(find.text('Client đã sửa: mô tả, hạn chót.'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('reconfirm-price')),
      '3.000.000',
    );
    await tester.enterText(find.byKey(const Key('reconfirm-days')), '12');
    await tapOn(tester, find.text('Gửi xác nhận'));
    expect(jobs.calls, contains('reconfirm re 2 3000000 12'));
    expect(_chip('Cần xác nhận lại (0)'), findsOneWidget);
  });

  testWidgets('invitations_open_and_decline', (tester) async {
    final jobs = _jobs();
    final router = await openJobsApp(
      tester,
      RouteNames.jobApplications,
      jobs: jobs,
    );
    await tapOn(tester, _chip('Lời mời (1)'));
    expect(find.text('Thiết kế menu'), findsOneWidget);
    expect(find.text('Mời bạn xem job này.'), findsOneWidget);
    await tapOn(tester, find.text('Từ chối lời mời'));
    expect(jobs.calls, contains('decline inv-1'));
    expect(find.text('Đã từ chối'), findsWidgets);
    expect(find.text('Từ chối lời mời'), findsNothing);
    await tapOn(tester, find.text('Xem job'));
    expect(router.state.uri.path, RouteNames.jobDetailPath('job-inv'));
  });
}
