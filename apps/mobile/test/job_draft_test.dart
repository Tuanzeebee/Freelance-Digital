import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_draft.dart';
import 'package:freelance_digital_mobile/features/jobs/data/job_models.dart';

// 13/11/2026 23:30 in Vietnam (16:30 UTC).
final _now = DateTime.utc(2026, 11, 13, 16, 30);

const _ok = JobDraft(
  title: 'Thiết kế logo quán cà phê',
  category: JobCategory.design,
  skills: ['Figma'],
  description:
      'Logo, bộ màu và hướng dẫn dùng logo cho một quán cà phê nhỏ ở Đà Nẵng.',
  deliverables: 'File logo\nHướng dẫn sử dụng',
  budgetMin: '2.000.000',
  budgetMax: '5.000.000',
  days: '14',
  deadline: '30/11/2026',
);

void main() {
  test('validates_like_web_before_publish', () {
    expect(_ok.validate(_now), isEmpty);
    final e = const JobDraft().validate(_now);
    expect(
      e.keys,
      containsAll(<String>[
        'title',
        'category',
        'skills',
        'description',
        'deliverables',
        'budgetMin',
        'budgetMax',
        'days',
        'deadline',
      ]),
    );
    expect(e['title'], 'Tối thiểu 10 ký tự');
    expect(e['budgetMin'], 'Nhập số tiền từ 100.000đ đến 2.000.000.000đ');
    final swapped = _ok.copy(budgetMin: '6.000.000').validate(_now);
    expect(swapped['budgetMax'], 'Phải lớn hơn hoặc bằng ngân sách tối thiểu');
    expect(_ok.copy(fixed: true, budgetMax: '').validate(_now), isEmpty);
    expect(
      _ok.copy(figma: 'https://example.com/x').validate(_now)['figma'],
      'Link Figma không hợp lệ (cần https://figma.com/design/…)',
    );
    expect(
      _ok
          .copy(figma: 'https://www.figma.com/design/AbCdEf1234567/x')
          .validate(_now),
      isEmpty,
    );
    expect(
      _ok
          .copy(deliverables: List.filled(11, 'x').join('\n'))
          .validate(_now)['deliverables'],
      'Tối đa 10 mục',
    );
  });

  test('nda_needs_summary_template_and_penalty', () {
    final e = _ok.copy(visibility: JobVisibility.nda).validate(_now);
    expect(e['summary'], 'Nhập tóm tắt công khai');
    expect(e['ndaTemplate'], 'Chọn mẫu NDA');
    expect(e['ndaPenalty'], 'Nhập số tiền từ 100.000đ đến 2.000.000.000đ');
    final full = _ok.copy(
      visibility: JobVisibility.nda,
      summary: 'Logo cho chuỗi cà phê, chi tiết sau NDA.',
      ndaTemplate: 'nda-v1',
      ndaPenalty: '10.000.000',
    );
    expect(full.validate(_now), isEmpty);
    expect(
      full
          .copy(summary: 'Ẩn${String.fromCharCode(0x200b)}giữa')
          .validate(_now)['summary'],
      'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn',
    );
  });

  test('deadline_follows_vietnam_time', () {
    // 23:30 on the 13th in Vietnam: the 13th is today, the 14th is fine.
    expect(
      _ok.copy(deadline: '13/11/2026').validate(_now)['deadline'],
      'Hạn chót phải sau hôm nay và trong vòng 365 ngày (giờ Việt Nam)',
    );
    expect(_ok.copy(deadline: '14/11/2026').validate(_now), isEmpty);
    expect(
      _ok.copy(deadline: '14/11/2027').validate(_now)['deadline'],
      isNotNull,
    );
    expect(
      _ok.copy(deadline: '31/02/2027').validate(_now)['deadline'],
      'Nhập ngày dạng dd/mm/yyyy',
    );
  });

  test('days_until_counts_from_vietnam_today', () {
    // 23:30 on the 13th in Vietnam: the 14th is one day away.
    expect(daysUntil(DateTime.utc(2026, 11, 14), _now), 1);
    expect(daysUntil(DateTime.utc(2026, 12, 13), _now), 30);
  });

  test('draft_save_needs_only_title', () {
    expect(
      const JobDraft(title: 'Thiết kế logo quán').validateDraft(),
      isEmpty,
    );
    expect(const JobDraft(title: 'ngắn').validateDraft().keys, ['title']);
  });

  test('to_input_maps_fields_like_web', () {
    final input = _ok
        .copy(fixed: true, budgetMax: '', summary: 'bỏ', ndaPenalty: '1')
        .toInput();
    expect(input, containsPair('budget_type', 'fixed'));
    expect(input, containsPair('budget_min_vnd', 2000000));
    expect(input, containsPair('budget_max_vnd', 2000000));
    expect(
      input,
      containsPair('deliverables', ['File logo', 'Hướng dẫn sử dụng']),
    );
    expect(input, containsPair('deadline', '2026-11-30'));
    expect(input, containsPair('duration_days', 14));
    expect(input, containsPair('project_type', 'one_time'));
    // Not an NDA job: no summary, penalty or template go out.
    expect(input, containsPair('summary', ''));
    expect(input, containsPair('nda_penalty_vnd', 0));
    expect(input, containsPair('nda_mode', ''));
    const articles = [(title: 'Điều 1', body: 'Bảo mật', locked: true)];
    final nda = _ok
        .copy(
          visibility: JobVisibility.nda,
          summary: 'Tóm tắt',
          ndaTemplate: 'nda-v1',
          ndaPenalty: '10.000.000',
        )
        .toInput(articles: articles);
    expect(nda, containsPair('nda_mode', 'template'));
    expect(nda, containsPair('nda_template', 'nda-v1'));
    expect(nda, containsPair('nda_penalty_vnd', 10000000));
    expect(nda['nda_articles'], [
      {'title': 'Điều 1', 'body': 'Bảo mật', 'locked': true},
    ]);
  });

  test('from_job_round_trips', () {
    const job = Job(
      id: 'j',
      status: JobStatus.draft,
      title: 'Thiết kế logo quán cà phê',
      category: JobCategory.design,
      projectType: ProjectType.longTerm,
      level: JobLevel.expert,
      skills: ['Figma'],
      description: 'Mô tả',
      deliverables: ['A', 'B'],
      budgetType: 'range',
      budgetMinVnd: 2000000,
      budgetMaxVnd: 5000000,
      durationDays: 14,
      effortDays: 12,
      deadline: '2026-11-30',
      visibility: JobVisibility.anonymous,
    );
    final d = JobDraft.fromJob(job);
    expect(d.deliverables, 'A\nB');
    expect(d.deadline, '30/11/2026');
    expect(d.budgetMin, '2.000.000');
    expect(d.days, '14');
    expect(d.toInput()['visibility'], 'anonymous');
    expect(d.toInput()['level'], 'expert');
    // The web's work-day estimate (ADR-013) survives a mobile edit.
    expect(d.toInput()['effort_days'], 12);
  });
}
