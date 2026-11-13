import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';

import 'support/jobs_scope.dart';
import 'support/profile_fakes.dart';

const _logo = Job(
  id: 'logo',
  status: JobStatus.open,
  title: 'Thiết kế logo quán cà phê',
  category: JobCategory.design,
  skills: ['Figma', 'Illustrator'],
  description: 'Logo và bộ nhận diện cho quán cà phê ở Đà Nẵng.',
  budgetType: 'range',
  budgetMinVnd: 2000000,
  budgetMaxVnd: 5000000,
  durationDays: 14,
);

const _nda = Job(
  id: 'secret',
  status: JobStatus.open,
  title: 'Ứng dụng ví nội bộ',
  category: JobCategory.programming,
  skills: ['Flutter', 'Dart', 'Go'],
  visibility: JobVisibility.nda,
  summary: 'Ứng dụng ví cho một ngân hàng, chi tiết sau khi ký NDA.',
);

void main() {
  testWidgets('list_shows_open_jobs', (tester) async {
    final jobs = RecordingJobs()
      ..pages = {
        null: (
          items: [
            viewOf(_logo, applicants: 4),
            viewOf(_nda, access: 'summary'),
          ],
          nextCursor: null,
        ),
      };
    await openJobsApp(tester, RouteNames.jobList, jobs: jobs);
    expect(find.text('Thiết kế logo quán cà phê'), findsOneWidget);
    expect(find.text('2–5 triệu ₫'), findsOneWidget);
    expect(find.text('14 ngày'), findsOneWidget);
    expect(find.text('4 người đã ứng tuyển'), findsOneWidget);
    expect(find.text('Lập trình · NDA'), findsOneWidget);
    expect(find.text('NDA'), findsOneWidget);
    expect(
      find.text('Ứng dụng ví cho một ngân hàng, chi tiết sau khi ký NDA.'),
      findsOneWidget,
    );
  });

  testWidgets('search_and_category_query_server', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobList, jobs: jobs);
    await tester.enterText(find.byKey(const Key('job-search')), ' logo ');
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(jobs.calls.last, 'open category=null q=logo skills= cursor=null');
    await tapOn(tester, find.widgetWithText(TextButton, 'Âm nhạc'));
    expect(jobs.calls.last, 'open category=music q=logo skills= cursor=null');
    expect(find.text('Không tìm thấy job phù hợp.'), findsOneWidget);
  });

  testWidgets('load_more_uses_cursor', (tester) async {
    final jobs = RecordingJobs()
      ..pages = {
        null: (items: [viewOf(_logo)], nextCursor: 'c2'),
        'c2': (items: [viewOf(_nda, access: 'summary')], nextCursor: null),
      };
    await openJobsApp(tester, RouteNames.jobList, jobs: jobs);
    expect(find.text('Ứng dụng ví nội bộ'), findsNothing);
    await tapOn(tester, find.byKey(const Key('job-list-more')));
    expect(jobs.calls.last, endsWith('cursor=c2'));
    expect(find.text('Ứng dụng ví nội bộ'), findsOneWidget);
    expect(find.text('Thiết kế logo quán cà phê'), findsOneWidget);
    expect(find.byKey(const Key('job-list-more')), findsNothing);
  });

  testWidgets('card_opens_detail_by_id', (tester) async {
    final jobs = RecordingJobs()
      ..pages = {
        null: (items: [viewOf(_logo)], nextCursor: null),
      }
      ..views['logo'] = viewOf(_logo);
    final router = await openJobsApp(tester, RouteNames.jobList, jobs: jobs);
    await tapOn(tester, find.byKey(const Key('job-card-logo')));
    expect(router.state.uri.path, '/jobs/view/logo');
    expect(jobs.calls.last, 'job logo');
  });

  testWidgets('recommendations_count_matching_skills', (tester) async {
    final jobs = RecordingJobs()
      ..pages = {
        null: (items: [viewOf(_nda, access: 'summary')], nextCursor: null),
      };
    await openJobsApp(tester, RouteNames.jobRecommendations, jobs: jobs);
    // vy's skills are Flutter and Dart; the job asks Flutter, Dart, Go.
    expect(
      jobs.calls.single,
      'open category=null q= skills=Flutter,Dart cursor=null',
    );
    expect(find.text('2/3'), findsOneWidget);
    expect(find.text('kỹ năng khớp'), findsOneWidget);
  });

  testWidgets('recommendations_without_skills_prompt', (tester) async {
    final jobs = RecordingJobs();
    final router = await openJobsApp(
      tester,
      RouteNames.jobRecommendations,
      jobs: jobs,
      profiles: FakeProfileRepository(me: vy.copyWith(skills: const [])),
    );
    expect(
      find.text('Thêm kỹ năng vào hồ sơ để nhận gợi ý job phù hợp.'),
      findsOneWidget,
    );
    expect(jobs.calls, isEmpty);
    await tapOn(tester, find.text('Thiết lập kỹ năng'));
    expect(router.state.uri.path, RouteNames.profileSkills);
  });
}
