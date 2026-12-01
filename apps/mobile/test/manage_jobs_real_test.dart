import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_draft.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';

import 'support/jobs_scope.dart';

Finder _tab(String label) => find.text(label);

String _ymd(DateTime d) =>
    '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

void main() {
  testWidgets('tabs_follow_job_status', (tester) async {
    await openJobsApp(tester, RouteNames.jobManage, jobs: RecordingJobs());
    expect(_tab('Nháp (1)'), findsOneWidget);
    expect(_tab('Đang mở (1)'), findsOneWidget);
    expect(_tab('Đã đóng (1)'), findsOneWidget);
    // X12: no "Đang thực hiện"; open jobs show first.
    expect(find.textContaining('Đang thực hiện'), findsNothing);
    expect(find.text('Xây dựng marketplace NFT'), findsOneWidget);
    await tapOn(tester, _tab('Nháp (1)'));
    expect(find.text('Website DeFi Dashboard'), findsOneWidget);
    await tapOn(tester, _tab('Đã đóng (1)'));
    expect(find.text('Smart Contract Audit & Optimize'), findsOneWidget);
  });

  testWidgets('shortlist_and_reject_set_client_status', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobManage, jobs: jobs);
    // Names come from the freelancers' profile cards.
    expect(find.text('Nguyễn Minh Khoa'), findsOneWidget);
    expect(find.text('37.500.000đ'), findsOneWidget);
    await tapOn(tester, find.text('Đưa vào danh sách chọn').first);
    expect(jobs.calls, contains('status mine-nft p-khoa shortlisted'));
    expect(find.text('Trong danh sách chọn'), findsOneWidget);
    await tapOn(tester, find.text('Từ chối').last);
    expect(find.text('Từ chối đề xuất?'), findsOneWidget);
    await tapOn(tester, find.widgetWithText(FilledButton, 'Từ chối'));
    expect(jobs.calls, contains('status mine-nft p-mai rejected'));
    // X13: no "Chấp nhận" / "Hoàn tác".
    expect(find.text('Chấp nhận'), findsNothing);
    expect(find.text('Hoàn tác'), findsNothing);
  });

  testWidgets('opening_a_new_proposal_marks_it_viewed', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobManage, jobs: jobs);
    expect(jobs.calls.where((c) => c.endsWith('viewed')), isEmpty);
    await tapOn(tester, find.bySemanticsLabel('Chọn Nguyễn Minh Khoa'));
    expect(jobs.calls, contains('status mine-nft p-khoa viewed'));
    // Already viewed: unselecting and selecting again sends nothing more.
    await tapOn(tester, find.bySemanticsLabel('Chọn Nguyễn Minh Khoa'));
    await tapOn(tester, find.bySemanticsLabel('Chọn Nguyễn Minh Khoa'));
    expect(jobs.calls.where((c) => c.endsWith('viewed')), hasLength(1));
  });

  testWidgets('create_contract_posts_proposal', (tester) async {
    final jobs = RecordingJobs();
    final router = await openJobsApp(tester, RouteNames.jobManage, jobs: jobs);
    expect(find.text('Tạo escrow'), findsNothing);
    await tapOn(tester, find.bySemanticsLabel('Chọn Nguyễn Minh Khoa'));
    await tapOn(tester, find.text('Tạo hợp đồng'));
    await tapOn(tester, find.widgetWithText(FilledButton, 'Tạo hợp đồng'));
    expect(jobs.calls, contains('contract mine-nft p-khoa'));
    expect(
      find.text('Đã tạo hợp đồng nháp với Nguyễn Minh Khoa.'),
      findsOneWidget,
    );
    // The new draft opens, for the client to finish and send (T7).
    expect(router.state.uri.path, RouteNames.contractPath('c-draft'));
    expect(find.text('Chi tiết hợp đồng'), findsOneWidget);
  });

  testWidgets('close_reopen_delete', (tester) async {
    final jobs = RecordingJobs();
    final router = await openJobsApp(
      tester,
      RouteNames.jobStatusPath('mine-nft'),
      jobs: jobs,
    );
    await tapOn(tester, find.text('Đóng job'));
    await tapOn(tester, find.text('Xác nhận đóng'));
    expect(find.text('Nhập lý do đóng job.'), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('close-job-reason')),
      'Đã tuyển',
    );
    await tapOn(tester, find.text('Xác nhận đóng'));
    expect(jobs.calls, contains('close mine-nft Đã tuyển'));
    expect(find.text('Job đã được đóng'), findsOneWidget);
    await tapOn(tester, find.text('Xóa job'));
    await tapOn(tester, find.text('Xác nhận xóa'));
    expect(jobs.calls, contains('delete mine-nft'));
    expect(router.state.uri.path, RouteNames.jobManage);
  });

  testWidgets('reopen_after_terminated_contract', (tester) async {
    final jobs = RecordingJobs()
      ..views['hired'] = viewOf(
        Job(
          id: 'hired',
          status: JobStatus.closed,
          title: 'Ứng dụng đặt bàn',
          clientId: 'me',
          closeReason: 'hired',
          durationDays: 20,
          closedAt: DateTime.now(),
        ),
      );
    await openJobsApp(tester, RouteNames.jobStatusPath('hired'), jobs: jobs);
    expect(find.text('Mở lại job'), findsOneWidget);
    await tapOn(tester, find.text('Mở lại job'));
    // The app counts in Vietnam days, whatever the machine's time zone (CI is UTC).
    final due = vnToday(DateTime.now()).add(const Duration(days: 20));
    await tapOn(tester, find.text('Mở lại'));
    expect(jobs.calls, contains('reopen hired ${_ymd(due)}'));
  });

  testWidgets('invitations_tab_lists_sent', (tester) async {
    final jobs = RecordingJobs()
      ..invitationsOf['mine-nft'] = [
        const Invitation(
          id: 'i1',
          jobId: 'mine-nft',
          freelancerId: 'mai',
          status: 'viewed',
        ),
      ];
    await openJobsApp(tester, RouteNames.jobStatusPath('mine-nft'), jobs: jobs);
    // Owner decision 13/11: "Thanh toán" became "Lời mời".
    expect(find.text('Thanh toán'), findsNothing);
    await tapOn(tester, find.text('Lời mời (1)'));
    expect(find.text('Trần Thị Mai'), findsOneWidget);
    expect(find.text('Đã xem'), findsOneWidget);
  });

  testWidgets('history_lists_revisions', (tester) async {
    final jobs = RecordingJobs()
      ..revisionsOf['mine-nft'] = [
        (
          revision: 2,
          changed: {
            'description': ['a', 'b'],
            'deadline': ['x', 'y'],
          },
          important: true,
          createdAt: DateTime.utc(2026, 11, 10),
        ),
      ];
    await openJobsApp(tester, RouteNames.jobStatusPath('mine-nft'), jobs: jobs);
    await tapOn(tester, find.text('Lịch sử'));
    expect(
      find.text('10/11/2026 · Lần sửa 2: mô tả, hạn chót'),
      findsOneWidget,
    );
    await tapOn(tester, find.text('Sửa job'));
    expect(find.text('Sửa job'), findsWidgets);
  });
}
