import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'support/jobs_scope.dart';

void main() {
  testWidgets('matches_render_real_cards', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(
      tester,
      RouteNames.jobMatchingFor('mine-nft'),
      jobs: jobs,
    );
    expect(jobs.calls, contains('match mine-nft'));
    expect(find.text('Xây dựng marketplace NFT'), findsOneWidget);
    expect(find.text('Nguyễn Minh Khoa'), findsOneWidget);
    expect(find.text('Blockchain Developer'), findsOneWidget);
    expect(find.text('92%'), findsOneWidget);
    expect(find.text('Top match'), findsOneWidget);
    expect(find.text('4.9 (128 đánh giá)'), findsOneWidget);
    // Only real data: no invented location.
    expect(find.text('Việt Nam'), findsNothing);
    expect(find.text('Đề xuất (2)'), findsOneWidget);
  });

  testWidgets('invite_sends_ids_and_message', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(
      tester,
      RouteNames.jobMatchingFor('mine-nft'),
      jobs: jobs,
    );
    await tapOn(tester, find.text('Mời ứng tuyển').first);
    await tester.enterText(
      find.byKey(const Key('invite-message')),
      'Mời bạn xem job này.',
    );
    await tapOn(tester, find.text('Gửi lời mời'));
    expect(jobs.calls, contains('invite mine-nft khoa Mời bạn xem job này.'));
    expect(find.text('Đã mời Nguyễn Minh Khoa.'), findsOneWidget);
    await tapOn(tester, find.text('Đã mời (1)'));
    expect(find.text('Nguyễn Minh Khoa'), findsOneWidget);
    expect(find.text('Trần Thị Mai'), findsNothing);
  });

  testWidgets('skipped_reason_is_shown', (tester) async {
    final jobs = RecordingJobs()..skip['mai'] = 'already_applied';
    await openJobsApp(
      tester,
      RouteNames.jobMatchingFor('mine-nft'),
      jobs: jobs,
    );
    await tapOn(tester, find.text('Mời ứng tuyển').last);
    await tapOn(tester, find.text('Gửi lời mời'));
    expect(
      find.text('Không mời được Trần Thị Mai: đã ứng tuyển.'),
      findsOneWidget,
    );
  });

  test('invitation_limit_has_vietnamese_copy', () {
    expect(
      ApiException.fromResponse(429, {
        'error': {'code': 'INVITATION_LIMIT'},
      }).message,
      'Bạn đã mời quá số lượng cho phép (20 người mỗi ngày, 50 người mỗi job).',
    );
  });

  testWidgets('empty_matches_state', (tester) async {
    final jobs = RecordingJobs()..matches = const [];
    await openJobsApp(
      tester,
      RouteNames.jobMatchingFor('mine-nft'),
      jobs: jobs,
    );
    expect(
      find.text(
        'Chưa tìm thấy freelancer phù hợp. Thử thêm kỹ năng hoặc mô tả rõ hơn.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('matching_error_is_not_retried', (tester) async {
    final jobs = RecordingJobs()
      ..matchError = ApiException.fromResponse(503, null);
    await openJobsApp(
      tester,
      RouteNames.jobMatchingFor('mine-nft'),
      jobs: jobs,
    );
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('Thử lại'), findsOneWidget);
    // ai-service allows 30 calls a minute: no automatic retries.
    expect(jobs.calls.where((c) => c.startsWith('match')), hasLength(1));
  });

  testWidgets('without_a_job_picks_my_first_open_job', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobMatching, jobs: jobs);
    expect(find.text('Xây dựng marketplace NFT'), findsOneWidget);
    expect(jobs.calls, contains('match mine-nft'));
  });
}
