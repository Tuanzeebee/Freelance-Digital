import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_draft.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';
import 'package:freelance_digital_mobile/shared/media/open_file.dart';

import 'support/jobs_scope.dart';

Future<void> _type(WidgetTester tester, String key, String text) async {
  final field = find.byKey(Key(key));
  await tester.ensureVisible(field);
  await tester.enterText(field, text);
  await tester.pumpAndSettle();
}

Future<void> _pick(WidgetTester tester, String key, String option) async {
  await tapOn(tester, find.byKey(Key(key)));
  await tester.tap(find.text(option).last);
  await tester.pumpAndSettle();
}

String _dmy(DateTime d) =>
    '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

/// Types [text] and adds it with the keyboard's Enter.
Future<void> _addTyped(WidgetTester tester, String key, String text) async {
  await _type(tester, key, text);
  await tester.testTextInput.receiveAction(TextInputAction.done);
  await tester.pumpAndSettle();
}

/// Opens the list behind + and ticks [items], then closes it.
Future<void> _pickFromList(
  WidgetTester tester,
  String tooltip,
  List<String> items,
) async {
  await tapOn(tester, find.byTooltip(tooltip));
  for (final item in items) {
    await tapOn(tester, find.text(item).last);
  }
  await tester.sendKeyEvent(LogicalKeyboardKey.escape);
  await tester.pumpAndSettle();
}

/// Opens the deadline picker and keeps the date it opens on (tomorrow).
Future<void> _pickDeadline(WidgetTester tester) async {
  await tapOn(tester, find.byKey(const Key('job-deadline')));
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
}

/// A complete public job.
Future<void> _fill(WidgetTester tester) async {
  await _type(tester, 'job-title', 'Thiết kế logo quán cà phê');
  await _pick(tester, 'job-category', 'Thiết kế');
  await _addTyped(tester, 'job-skill', 'Figma');
  await _type(
    tester,
    'job-description',
    'Logo, bộ màu và hướng dẫn dùng logo cho một quán cà phê nhỏ ở Đà Nẵng.',
  );
  await _addTyped(tester, 'job-deliverables', 'File logo');
  await _type(tester, 'budget-min', '2000000');
  await _type(tester, 'budget-max', '5000000');
  await _pickDeadline(tester);
  await _type(tester, 'job-days', '14');
}

Finder _button(String label) => find.widgetWithText(TextButton, label);

void main() {
  testWidgets('skills_and_deliverables_picked_or_typed', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobCreate, jobs: jobs);
    await _type(tester, 'job-title', 'Thiết kế logo quán cà phê');
    // + opens web's list to scroll and tick, without the keyboard.
    await tapOn(tester, find.byTooltip('Chọn kỹ năng'));
    expect(tester.testTextInput.isVisible, isFalse);
    await tapOn(tester, find.text('Figma').last);
    await tapOn(tester, find.text('React').last);
    // Ticking again takes it out; the list stays open meanwhile.
    await tapOn(tester, find.text('React').last);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    // Typing and Enter adds anything else.
    await _addTyped(tester, 'job-skill', 'Webflow');
    await _addTyped(tester, 'job-skill', 'webflow');
    expect(find.text('2/15'), findsOneWidget);
    await _pickFromList(tester, 'Chọn sản phẩm bàn giao', [
      'Figma Prototype hoàn chỉnh (Desktop & Mobile)',
    ]);
    await _addTyped(tester, 'job-deliverables', 'File logo');
    expect(find.text('2/10'), findsOneWidget);
    await tapOn(tester, find.byKey(const Key('job-save-draft')));
    expect(jobs.input!['skills'], ['Figma', 'Webflow']);
    expect(jobs.input!['deliverables'], [
      'Figma Prototype hoàn chỉnh (Desktop & Mobile)',
      'File logo',
    ]);
  });

  testWidgets('deadline_picker_fills_days', (tester) async {
    await openJobsApp(tester, RouteNames.jobCreate, jobs: RecordingJobs());
    await tapOn(tester, find.byKey(const Key('job-deadline')));
    expect(find.byType(DatePickerDialog), findsOneWidget);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    final tomorrow = vnToday(DateTime.now()).add(const Duration(days: 1));
    expect(find.widgetWithText(TextField, _dmy(tomorrow)), findsOneWidget);
    // Days from today to the deadline, which the client can still change.
    expect(find.widgetWithText(TextField, '1'), findsOneWidget);
    await _type(tester, 'job-days', '3');
    expect(find.widgetWithText(TextField, '3'), findsOneWidget);
  });

  testWidgets('validates_like_web_before_publish', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobCreate, jobs: jobs);
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    expect(find.text('Tối thiểu 10 ký tự'), findsWidgets);
    expect(find.text('Chọn danh mục'), findsOneWidget);
    expect(find.text('Chọn hạn chót'), findsOneWidget);
    expect(jobs.calls.where((c) => c.startsWith('create')), isEmpty);
  });

  testWidgets('save_draft_creates_then_updates', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobCreate, jobs: jobs);
    await _type(tester, 'job-title', 'Thiết kế logo quán cà phê');
    await tapOn(tester, find.byKey(const Key('job-save-draft')));
    expect(jobs.calls.last, startsWith('create draft-'));
    expect(find.text('Đã lưu nháp.'), findsOneWidget);
    final id = jobs.calls.last.split(' ').last;
    await _type(tester, 'job-title', 'Thiết kế logo và menu quán');
    await tapOn(tester, find.byKey(const Key('job-save-draft')));
    expect(jobs.calls.last, 'update $id');
    expect(jobs.input!['title'], 'Thiết kế logo và menu quán');
  });

  testWidgets('publish_saves_then_publishes', (tester) async {
    final jobs = RecordingJobs();
    final router = await openJobsApp(tester, RouteNames.jobCreate, jobs: jobs);
    await _fill(tester);
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    expect(jobs.calls.where((c) => c.startsWith('create')), hasLength(1));
    final id = jobs.calls
        .firstWhere((c) => c.startsWith('create'))
        .split(' ')[1];
    expect(jobs.calls, contains('publish $id -'));
    // Then AI matching runs for the new job (T6).
    expect(jobs.calls.last, 'match $id');
    expect(jobs.input!['budget_min_vnd'], 2000000);
    expect(jobs.input!['skills'], ['Figma']);
    expect(find.text('Đã đăng job.'), findsOneWidget);
    expect(router.state.uri.path, startsWith(RouteNames.jobMatching));
  });

  testWidgets('publish_nda_sends_confirmed_hash', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobCreate, jobs: jobs);
    await _fill(tester);
    await _pick(tester, 'job-visibility', 'NDA');
    await _type(
      tester,
      'job-summary',
      'Logo cho chuỗi cà phê, chi tiết sau NDA.',
    );
    await _pick(tester, 'job-nda-template', 'NDA tiêu chuẩn (demo)');
    await _type(tester, 'job-nda-penalty', '10000000');
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    // The client reads the NDA the server will hash before publishing.
    expect(find.text('Xác nhận NDA'), findsOneWidget);
    await tapOn(tester, find.text('Xác nhận và đăng'));
    final id = jobs.calls
        .firstWhere((c) => c.startsWith('create'))
        .split(' ')[1];
    expect(jobs.calls, contains('publish $id hash-$id'));
    expect(jobs.input!['nda_mode'], 'template');
    expect(jobs.input!['nda_penalty_vnd'], 10000000);
  });

  testWidgets('attachments_upload_after_draft', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(
      tester,
      RouteNames.jobCreate,
      jobs: jobs,
      overrides: [
        pickFilesProvider.overrideWithValue(
          ({extensions}) async => [
            (name: 'brief.pdf', bytes: Uint8List.fromList([1, 2, 3])),
          ],
        ),
      ],
    );
    await tapOn(tester, find.byKey(const Key('job-attach')));
    // Files belong to a job: without a title there is no draft to attach to.
    expect(
      find.text('Nhập tiêu đề (tối thiểu 10 ký tự) trước khi đính kèm.'),
      findsOneWidget,
    );
    await _type(tester, 'job-title', 'Thiết kế logo quán cà phê');
    await tapOn(tester, find.byKey(const Key('job-attach')));
    final id = jobs.calls
        .firstWhere((c) => c.startsWith('create'))
        .split(' ')[1];
    expect(jobs.calls.last, 'upload $id brief.pdf');
    expect(find.text('brief.pdf'), findsOneWidget);
  });

  testWidgets('edit_prefills_existing_job', (tester) async {
    final due = DateTime.now().add(const Duration(days: 40));
    String two(int n) => n.toString().padLeft(2, '0');
    final jobs = RecordingJobs()
      ..views['open-1'] = viewOf(
        Job(
          id: 'open-1',
          status: JobStatus.open,
          title: 'Landing page cho studio',
          category: JobCategory.programming,
          skills: ['Next.js'],
          description: 'Một landing page song ngữ cho studio thiết kế nhỏ.',
          deliverables: ['Mã nguồn'],
          budgetType: 'fixed',
          budgetMinVnd: 6000000,
          budgetMaxVnd: 6000000,
          durationDays: 10,
          effortDays: 8,
          deadline: '${due.year}-${two(due.month)}-${two(due.day)}',
        ),
      );
    await openJobsApp(tester, RouteNames.jobEditPath('open-1'), jobs: jobs);
    expect(find.text('Sửa job'), findsWidgets);
    expect(
      find.widgetWithText(TextField, 'Landing page cho studio'),
      findsOneWidget,
    );
    expect(find.widgetWithText(TextField, '6.000.000'), findsOneWidget);
    expect(
      find.widgetWithText(
        TextField,
        '${two(due.day)}/${two(due.month)}/${due.year}',
      ),
      findsOneWidget,
    );
    // An open job is saved in place; there is no draft button.
    expect(find.byKey(const Key('job-save-draft')), findsNothing);
    await _type(tester, 'job-title', 'Landing page song ngữ cho studio');
    await tapOn(tester, find.byKey(const Key('job-primary-action')));
    expect(jobs.calls, contains('update open-1'));
    expect(jobs.calls.where((c) => c.startsWith('publish')), isEmpty);
    // Work days set on web (ADR-013) are not reset by a mobile edit.
    expect(jobs.input!['effort_days'], 8);
    expect(find.text('Đã lưu thay đổi.'), findsOneWidget);
  });

  testWidgets('editing_an_nda_job_keeps_its_nda', (tester) async {
    final due = DateTime.now().add(const Duration(days: 40));
    String two(int n) => n.toString().padLeft(2, '0');
    Job nda(String id, String mode) => Job(
      id: id,
      status: JobStatus.open,
      title: 'Ứng dụng ví nội bộ ngân hàng',
      category: JobCategory.programming,
      skills: const ['Flutter'],
      description: 'Ứng dụng ví nội bộ cho một ngân hàng, cần bảo mật cao.',
      deliverables: const ['Mã nguồn'],
      budgetType: 'fixed',
      budgetMinVnd: 60000000,
      budgetMaxVnd: 60000000,
      durationDays: 60,
      deadline: '${due.year}-${two(due.month)}-${two(due.day)}',
      visibility: JobVisibility.nda,
      summary: 'Ví cho một ngân hàng.',
      ndaPenaltyVnd: mode == 'file' ? 0 : 50000000,
      ndaTemplate: mode == 'file' ? '' : 'nda-v1',
      ndaMode: mode,
      ndaFileId: mode == 'file' ? 'pdf-1' : null,
      ndaArticles: mode == 'file'
          ? const []
          : const [
              (title: 'Điều 9', body: 'Sửa riêng trên web', locked: false),
            ],
    );
    final jobs = RecordingJobs()
      ..views['tpl'] = viewOf(nda('tpl', 'template'))
      ..views['pdf'] = viewOf(nda('pdf', 'file'));
    for (final id in ['tpl', 'pdf']) {
      await openJobsApp(tester, RouteNames.jobEditPath(id), jobs: jobs);
      await tapOn(tester, find.byKey(const Key('job-primary-action')));
      expect(jobs.calls, contains('update $id'));
      final input = jobs.input!;
      if (id == 'tpl') {
        // The articles the client edited on web go back unchanged.
        expect(input['nda_mode'], 'template');
        expect(input['nda_articles'], [
          {'title': 'Điều 9', 'body': 'Sửa riêng trên web', 'locked': false},
        ]);
      } else {
        // A PDF NDA stays a PDF NDA.
        expect(input['nda_mode'], 'file');
        expect(input['nda_file_id'], 'pdf-1');
        expect(input['nda_template'], '');
        expect(input['nda_articles'], isNull);
      }
    }
  });

  testWidgets('budget_suggestion_fills_form', (tester) async {
    final jobs = RecordingJobs();
    await openJobsApp(tester, RouteNames.jobCreate, jobs: jobs);
    await _pick(tester, 'job-category', 'Thiết kế');
    await tapOn(tester, _button('AI gợi ý giá'));
    await _type(tester, 'pricing-days', '10');
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(jobs.calls.last, 'budget design intermediate  10');
    // Demo rates: 0,8 / 1,2 / 1,8 triệu ₫ a day × 10 days.
    expect(find.text('8–18 triệu ₫'), findsOneWidget);
    expect(find.text('12 triệu ₫'), findsOneWidget);
    await tapOn(tester, find.text('Áp dụng ngân sách'));
    expect(find.widgetWithText(TextField, '8.000.000'), findsOneWidget);
    expect(find.widgetWithText(TextField, '18.000.000'), findsOneWidget);
  });

  testWidgets('budget_unavailable_shows_message', (tester) async {
    final jobs = RecordingJobs()
      ..budgetError = ApiException.fromResponse(503, null);
    await openJobsApp(tester, RouteNames.jobPricing, jobs: jobs);
    await _pick(tester, 'pricing-category', 'Lập trình');
    expect(
      find.text(
        'AI gợi ý giá đang không khả dụng. Bạn vẫn có thể tự nhập ngân sách.',
      ),
      findsOneWidget,
    );
    final apply = tester.widget<TextButton>(
      find.ancestor(
        of: find.text('Áp dụng ngân sách'),
        matching: find.byType(TextButton),
      ),
    );
    expect(apply.onPressed, isNull);
  });
}
