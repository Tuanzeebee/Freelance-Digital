import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';

import 'support/jobs_scope.dart';
import 'support/profile_fakes.dart';

const _web = Job(
  id: 'web',
  status: JobStatus.open,
  title: 'Landing page cho studio',
  category: JobCategory.programming,
  skills: ['Next.js'],
  description: 'Một landing page song ngữ.',
  deliverables: ['Mã nguồn', 'Hướng dẫn deploy'],
  budgetType: 'range',
  budgetMinVnd: 4000000,
  budgetMaxVnd: 6000000,
  durationDays: 10,
);

const _nda = Job(
  id: 'secret',
  status: JobStatus.open,
  title: 'Ứng dụng ví nội bộ',
  category: JobCategory.programming,
  visibility: JobVisibility.nda,
  summary: 'Ví cho một ngân hàng.',
  ndaPenaltyVnd: 50000000,
);

const _letter =
    'Tôi đã làm nhiều landing page Next.js song ngữ, bàn giao kèm hướng dẫn deploy.';

Future<void> _type(WidgetTester tester, String key, String text) async {
  final field = find.byKey(Key(key));
  await tester.ensureVisible(field);
  await tester.enterText(field, text);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('detail_loads_by_id_with_defaults', (tester) async {
    final jobs = RecordingJobs()..views['web'] = viewOf(_web, applicants: 2);
    await openJobsApp(tester, RouteNames.jobDetailPath('web'), jobs: jobs);
    expect(jobs.calls, ['job web']);
    expect(find.text('Landing page cho studio'), findsOneWidget);
    // Budget midpoint and the job's duration.
    expect(find.widgetWithText(TextFormField, '5.000.000'), findsOneWidget);
    expect(find.widgetWithText(TextFormField, '10'), findsOneWidget);
    // Owner decision: the verified box shows when KYC is approved.
    expect(find.text('Hồ sơ của bạn đã được xác minh'), findsOneWidget);
    await tapOn(tester, find.text('Xem chi tiết'));
    expect(find.text('• Hướng dẫn deploy'), findsOneWidget);
    expect(find.text('2 người đã ứng tuyển'), findsOneWidget);
  });

  testWidgets('verified_box_needs_kyc', (tester) async {
    final jobs = RecordingJobs()..views['web'] = viewOf(_web);
    await openJobsApp(
      tester,
      RouteNames.jobDetailPath('web'),
      jobs: jobs,
      profiles: FakeProfileRepository(
        me: vy.copyWith(kycVerified: false, kycStatus: null),
      ),
    );
    expect(find.byKey(const Key('proposal-letter')), findsOneWidget);
    expect(find.text('Hồ sơ của bạn đã được xác minh'), findsNothing);
  });

  testWidgets('nda_summary_hides_form_until_signed', (tester) async {
    final jobs = RecordingJobs()
      ..views['secret'] = viewOf(_nda, access: 'summary');
    await openJobsApp(tester, RouteNames.jobDetailPath('secret'), jobs: jobs);
    expect(find.byKey(const Key('job-nda-notice')), findsOneWidget);
    expect(find.text('Phí phạt khi vi phạm: 50.000.000đ'), findsOneWidget);
    expect(find.byKey(const Key('proposal-letter')), findsNothing);
    expect(find.text('Đọc và ký NDA'), findsOneWidget);
  });

  testWidgets('sign_nda_reloads_full_view', (tester) async {
    final jobs = RecordingJobs()
      ..views['secret'] = viewOf(_nda, access: 'summary');
    await openJobsApp(tester, RouteNames.jobDetailPath('secret'), jobs: jobs);
    await tapOn(tester, find.text('Đọc và ký NDA'));
    expect(find.text('Thỏa thuận bảo mật (NDA)'), findsOneWidget);
    final sign = find.byKey(const Key('nda-sign'));
    expect(tester.widget<FilledButton>(sign).onPressed, isNull);
    await tapOn(tester, find.byKey(const Key('nda-agree')));
    await tapOn(tester, sign);
    expect(jobs.calls, contains('accept secret hash-secret'));
    expect(jobs.calls.where((c) => c == 'job secret'), hasLength(2));
    expect(find.byKey(const Key('proposal-letter')), findsOneWidget);
    expect(find.byKey(const Key('job-nda-notice')), findsNothing);
  });

  testWidgets('apply_validates_terms', (tester) async {
    final jobs = RecordingJobs()..views['web'] = viewOf(_web);
    await openJobsApp(tester, RouteNames.jobDetailPath('web'), jobs: jobs);
    await _type(tester, 'proposal-letter', 'Ngắn quá');
    await _type(tester, 'proposal-amount', '50000');
    await _type(tester, 'proposal-days', '400');
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    expect(find.text('Thư giới thiệu tối thiểu 50 ký tự.'), findsOneWidget);
    expect(
      find.text('Giá đề xuất từ 100.000đ đến 2.000.000.000đ.'),
      findsOneWidget,
    );
    expect(find.text('Từ 1 đến 365 ngày.'), findsOneWidget);
    expect(jobs.calls.where((c) => c.startsWith('apply')), isEmpty);
  });

  testWidgets('apply_posts_and_opens_my_proposals', (tester) async {
    final jobs = RecordingJobs()..views['web'] = viewOf(_web);
    final router = await openJobsApp(
      tester,
      RouteNames.jobDetailPath('web'),
      jobs: jobs,
    );
    await _type(tester, 'proposal-letter', _letter);
    await _type(tester, 'proposal-amount', '4.500.000');
    await _type(tester, 'proposal-days', '9');
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    expect(jobs.calls, contains('apply web 4500000 9'));
    expect(router.state.uri.path, RouteNames.jobApplications);
    expect(find.text('Đã gửi ứng tuyển.'), findsOneWidget);
  });

  testWidgets('already_applied_is_reported', (tester) async {
    final jobs = RecordingJobs()..views['web'] = viewOf(_web);
    await jobs.apply('web', 4500000, 9, _letter);
    jobs.calls.clear();
    await openJobsApp(tester, RouteNames.jobDetailPath('web'), jobs: jobs);
    await _type(tester, 'proposal-letter', _letter);
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    expect(find.text('Bạn đã ứng tuyển job này.'), findsOneWidget);
    expect(find.text('Xem danh sách'), findsOneWidget);
  });

  testWidgets('attachment_opens_downloaded_file', (tester) async {
    final jobs = RecordingJobs()
      ..views['web'] = viewOf(_web).copyWith(
        attachments: const [
          Attachment(id: 'a1', filename: 'brief.pdf', scanStatus: 'clean'),
          Attachment(id: 'a2', filename: 'raw.zip'),
        ],
      );
    final opened = <String>[];
    await openJobsApp(
      tester,
      RouteNames.jobDetailPath('web'),
      jobs: jobs,
      open: (name, bytes) async {
        opened.add('$name ${bytes.length}');
        return true;
      },
    );
    await tapOn(tester, find.text('Xem chi tiết'));
    expect(find.text('Tài liệu của client'), findsOneWidget);
    expect(find.text('Đang quét'), findsOneWidget);
    await tapOn(tester, find.byKey(const Key('attachment-a2')));
    expect(opened, isEmpty);
    await tapOn(tester, find.byKey(const Key('attachment-a1')));
    expect(jobs.calls, contains('download web a1'));
    expect(opened, ['brief.pdf 2']);
  });
}
