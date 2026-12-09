import '../../../core/utils/formatters.dart';
import 'job_models.dart';
import '../../../core/config/app_prefs.dart';

/// The post/edit form as typed, checked like web `validateStep` (which
/// mirrors job-service `ValidatePublish`). Money is typed with dots.
class JobDraft {
  const JobDraft({
    this.title = '',
    this.category,
    this.projectType = ProjectType.oneTime,
    this.level = JobLevel.intermediate,
    this.skills = const [],
    this.description = '',
    this.deliverables = '',
    this.audience = '',
    this.figma = '',
    this.fixed = false,
    this.budgetMin = '',
    this.budgetMax = '',
    this.days = '',
    this.deadline = '',
    this.visibility = JobVisibility.public,
    this.summary = '',
    this.ndaTemplate = '',
    this.ndaPenalty = '',
    this.ndaMode = 'template',
    this.ndaFileId,
    this.ndaArticles = const [],
    this.effortDays = 0,
  });

  final String title, description, audience, figma;

  /// One deliverable per line.
  final String deliverables;
  final JobCategory? category;
  final ProjectType projectType;
  final JobLevel level;
  final List<String> skills;
  final bool fixed;
  final String budgetMin, budgetMax, days;

  /// dd/mm/yyyy.
  final String deadline;
  final JobVisibility visibility;
  final String summary, ndaTemplate, ndaPenalty;

  /// `template`, or `file` for a PDF NDA uploaded on web (kept as it is:
  /// mobile only offers templates, T3).
  final String ndaMode;
  final String? ndaFileId;

  /// The saved articles, sent back unchanged unless a template is chosen.
  final List<NdaArticle> ndaArticles;

  /// Set on web (ADR-013); mobile has no field for it, so it goes back as is.
  final int effortDays;

  factory JobDraft.fromJob(Job j) => JobDraft(
    title: j.title,
    category: j.category,
    projectType: j.projectType ?? ProjectType.oneTime,
    level: j.level ?? JobLevel.intermediate,
    skills: j.skills,
    description: j.description,
    deliverables: j.deliverables.join('\n'),
    audience: j.targetAudience,
    figma: j.figmaUrl,
    fixed: j.budgetType == 'fixed',
    budgetMin: j.budgetMinVnd > 0 ? _group(j.budgetMinVnd) : '',
    budgetMax: j.budgetMaxVnd > 0 ? _group(j.budgetMaxVnd) : '',
    days: j.durationDays > 0 ? '${j.durationDays}' : '',
    deadline: formatDeadline(j.deadline) == '—'
        ? ''
        : formatDeadline(j.deadline),
    visibility: j.visibility,
    summary: j.summary,
    ndaTemplate: j.ndaTemplate,
    ndaPenalty: j.ndaPenaltyVnd > 0 ? _group(j.ndaPenaltyVnd) : '',
    ndaMode: j.ndaMode == 'file' ? 'file' : 'template',
    ndaFileId: j.ndaFileId,
    ndaArticles: j.ndaArticles,
    effortDays: j.effortDays,
  );

  JobDraft copy({
    String? title,
    JobCategory? category,
    ProjectType? projectType,
    JobLevel? level,
    List<String>? skills,
    String? description,
    String? deliverables,
    String? audience,
    String? figma,
    bool? fixed,
    String? budgetMin,
    String? budgetMax,
    String? days,
    String? deadline,
    JobVisibility? visibility,
    String? summary,
    String? ndaTemplate,
    String? ndaPenalty,
  }) => JobDraft(
    title: title ?? this.title,
    category: category ?? this.category,
    projectType: projectType ?? this.projectType,
    level: level ?? this.level,
    skills: skills ?? this.skills,
    description: description ?? this.description,
    deliverables: deliverables ?? this.deliverables,
    audience: audience ?? this.audience,
    figma: figma ?? this.figma,
    fixed: fixed ?? this.fixed,
    budgetMin: budgetMin ?? this.budgetMin,
    budgetMax: budgetMax ?? this.budgetMax,
    days: days ?? this.days,
    deadline: deadline ?? this.deadline,
    visibility: visibility ?? this.visibility,
    summary: summary ?? this.summary,
    ndaTemplate: ndaTemplate ?? this.ndaTemplate,
    ndaPenalty: ndaPenalty ?? this.ndaPenalty,
    ndaMode: ndaMode,
    ndaFileId: ndaFileId,
    ndaArticles: ndaArticles,
    effortDays: effortDays,
  );

  bool get isNda => visibility == JobVisibility.nda;
  bool get ndaFile => isNda && ndaMode == 'file';

  List<String> get deliverableList => [
    for (final line in deliverables.split('\n'))
      if (line.trim().isNotEmpty) line.trim(),
  ];

  /// What saving a draft needs: a title the server accepts.
  Map<String, String> validateDraft() {
    final e = <String, String>{};
    _text(e, 'title', title, 10, 120);
    return e;
  }

  /// Every rule publishing checks; {} means the job can go out. [now] is
  /// any instant: the deadline is compared in Vietnam time.
  Map<String, String> validate(DateTime now) {
    final e = <String, String>{};
    void fail(String k, String m) => e[k] ??= m;
    _text(e, 'title', title, 10, 120);
    if (category == null) {
      fail('category', tr('Chọn danh mục', 'Pick a category'));
    }
    if (skills.isEmpty) {
      fail('skills', tr('Cần ít nhất 1 mục', 'Add at least 1 item'));
    }
    if (skills.length > 15) {
      fail('skills', tr('Tối đa 15 mục', 'At most 15 items'));
    }
    for (final s in skills) {
      if (s.runes.length > 50) {
        fail(
          'skills',
          tr('Mỗi mục tối đa 50 ký tự', 'Each item at most 50 characters'),
        );
      }
    }
    _text(e, 'description', description, 50, 5000);
    final items = deliverableList;
    if (items.isEmpty) {
      fail('deliverables', tr('Cần ít nhất 1 mục', 'Add at least 1 item'));
    }
    if (items.length > 10) {
      fail('deliverables', tr('Tối đa 10 mục', 'At most 10 items'));
    }
    for (final d in items) {
      if (d.runes.length > 200) {
        fail(
          'deliverables',
          tr('Mỗi mục tối đa 200 ký tự', 'Each item at most 200 characters'),
        );
      }
    }
    _text(e, 'audience', audience, 0, 300);
    if (figma.trim().isNotEmpty && !validFigma(figma)) {
      fail(
        'figma',
        tr(
          'Link Figma không hợp lệ (cần https://figma.com/design/…)',
          'Invalid Figma link (needs https://figma.com/design/…)',
        ),
      );
    }
    final lo = _money(e, 'budgetMin', budgetMin);
    if (!fixed) {
      final hi = _money(e, 'budgetMax', budgetMax);
      if (lo != null && hi != null && lo > hi) {
        fail(
          'budgetMax',
          tr(
            'Phải lớn hơn hoặc bằng ngân sách tối thiểu',
            'Must be at least the minimum budget',
          ),
        );
      }
    }
    final d = int.tryParse(days.trim());
    if (d == null || d < 1 || d > JobLimits.maxDays) {
      fail(
        'days',
        tr(
          'Thời gian từ 1 đến ${JobLimits.maxDays} ngày',
          'Duration from 1 to ${JobLimits.maxDays} days',
        ),
      );
    }
    final due = parseDay(deadline);
    if (deadline.trim().isEmpty) {
      fail('deadline', tr('Chọn hạn chót', 'Pick a deadline'));
    } else if (due == null) {
      fail(
        'deadline',
        tr('Nhập ngày dạng dd/mm/yyyy', 'Enter the date as dd/mm/yyyy'),
      );
    } else {
      final today = vnToday(now);
      if (!due.isAfter(today) ||
          due.isAfter(today.add(const Duration(days: JobLimits.maxDays)))) {
        fail(
          'deadline',
          tr(
            'Hạn chót phải sau hôm nay và trong vòng ${JobLimits.maxDays} ngày (giờ Việt Nam)',
            'The deadline must be after today and within ${JobLimits.maxDays} days (Vietnam time)',
          ),
        );
      }
    }
    if (isNda) {
      if (summary.trim().isEmpty) {
        fail('summary', tr('Nhập tóm tắt công khai', 'Enter a public summary'));
      } else if (hasHiddenChars(summary)) {
        fail(
          'summary',
          tr(
            'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn',
            'Contains control or hidden formatting characters',
          ),
        );
      } else {
        _text(e, 'summary', summary, 0, JobLimits.maxSummary);
      }
      if (ndaFile) {
        if (ndaFileId == null) {
          fail(
            'ndaTemplate',
            tr(
              'Tải file NDA (PDF) trên web',
              'Upload the NDA file (PDF) on the web',
            ),
          );
        }
      } else {
        if (ndaTemplate.isEmpty) {
          fail('ndaTemplate', tr('Chọn mẫu NDA', 'Pick an NDA template'));
        }
        _money(e, 'ndaPenalty', ndaPenalty);
      }
    }
    return e;
  }

  /// The POST/PUT /jobs body (web `toJobInput`). Unset numbers are 0, which
  /// the server reads as "not set" in a draft. [articles] are a newly chosen
  /// template's; null keeps [ndaArticles].
  Map<String, Object?> toInput({List<NdaArticle>? articles}) {
    final lo = parseMoney(budgetMin) ?? 0;
    final kept = articles ?? ndaArticles;
    final template = isNda && !ndaFile;
    final figmaUrl = figma.trim();
    return {
      'title': title.trim(),
      'category': category?.name ?? '',
      'project_type': projectType.api,
      'level': level.name,
      'skills': [
        for (final s in skills)
          if (s.trim().isNotEmpty) s.trim(),
      ],
      'description': description.trim(),
      'deliverables': deliverableList,
      'target_audience': audience.trim(),
      'figma_url': figmaUrl,
      'budget_type': fixed ? 'fixed' : 'range',
      'budget_min_vnd': lo,
      'budget_max_vnd': fixed ? lo : (parseMoney(budgetMax) ?? 0),
      'duration_days': int.tryParse(days.trim()) ?? 0,
      'effort_days': effortDays,
      'deadline': switch (parseDay(deadline)) {
        final d? =>
          '${d.year.toString().padLeft(4, '0')}-${_two(d.month)}-${_two(d.day)}',
        null => '',
      },
      'visibility': visibility.name,
      'summary': isNda ? summary.trim() : '',
      'nda_penalty_vnd': template ? (parseMoney(ndaPenalty) ?? 0) : 0,
      'nda_extra_terms': '',
      'nda_mode': isNda ? (ndaFile ? 'file' : 'template') : '',
      'nda_template': template ? ndaTemplate : '',
      'nda_articles': template
          ? [
              for (final a in kept)
                {'title': a.title, 'body': a.body, 'locked': a.locked},
            ]
          : null,
      'nda_file_id': ndaFile ? ndaFileId : null,
    };
  }

  static void _text(Map<String, String> e, String k, String v, int lo, int hi) {
    final n = v.trim().runes.length;
    if (v.runes.any(_isControl)) {
      e[k] ??= tr(
        'Chứa ký tự điều khiển không hợp lệ',
        'Contains invalid control characters',
      );
    } else if (n > hi) {
      e[k] ??= tr('Tối đa $hi ký tự', 'At most $hi characters');
    } else if (n < lo) {
      e[k] ??= tr('Tối thiểu $lo ký tự', 'At least $lo characters');
    }
  }

  static int? _money(Map<String, String> e, String k, String raw) {
    final v = parseMoney(raw);
    if (v == null || v < JobLimits.minVnd || v > JobLimits.maxVnd) {
      e[k] ??= tr(
        'Nhập số tiền từ ${formatVnd(JobLimits.minVnd)} đến ${formatVnd(JobLimits.maxVnd)}',
        'Enter an amount from ${formatVnd(JobLimits.minVnd)} to ${formatVnd(JobLimits.maxVnd)}',
      );
      return null;
    }
    return v;
  }
}

final _figma = RegExp(
  r'^https://(www\.)?figma\.com/(file|design|proto|board|slides)/[A-Za-z0-9]{10,}(/[^\s]*)?(\?[^\s]*)?$',
);

/// The shape job-service's NormalizeFigmaURL accepts; it canonicalizes.
bool validFigma(String raw) => _figma.hasMatch(raw.trim());

String _two(int n) => n.toString().padLeft(2, '0');
String _group(int v) =>
    v.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.');

/// Digits only, so "2.000.000" and "2000000" read the same.
int? parseMoney(String text) {
  final digits = text.replaceAll(RegExp(r'[^0-9]'), '');
  return digits.isEmpty || digits.length > 12 ? null : int.parse(digits);
}

/// "30/11/2026" → that date (UTC midnight), or null when not a real date.
DateTime? parseDay(String text) {
  final m = RegExp(r'^(\d{1,2})/(\d{1,2})/(\d{4})$').firstMatch(text.trim());
  if (m == null) return null;
  final d = int.parse(m[1]!), mo = int.parse(m[2]!), y = int.parse(m[3]!);
  final date = DateTime.utc(y, mo, d);
  return date.year == y && date.month == mo && date.day == d ? date : null;
}

/// Days from Vietnam's today to [due] (a UTC-midnight date).
int daysUntil(DateTime due, DateTime now) =>
    due.difference(vnToday(now)).inDays;

/// Today's calendar date in Vietnam (UTC+7), as UTC midnight.
DateTime vnToday(DateTime now) {
  final vn = now.toUtc().add(const Duration(hours: 7));
  return DateTime.utc(vn.year, vn.month, vn.day);
}

/// A control character other than tab, newline and carriage return.
bool _isControl(int c) =>
    c <= 0x08 ||
    c == 0x0b ||
    c == 0x0c ||
    (c >= 0x0e && c <= 0x1f) ||
    (c >= 0x7f && c <= 0x9f);

/// A Unicode format character (Cf): zero-width, bidi overrides, BOM.
bool _isFormat(int c) =>
    c == 0xad ||
    (c >= 0x600 && c <= 0x605) ||
    c == 0x61c ||
    c == 0x6dd ||
    c == 0x70f ||
    c == 0x180e ||
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x202a && c <= 0x202e) ||
    (c >= 0x2060 && c <= 0x2064) ||
    (c >= 0x2066 && c <= 0x206f) ||
    c == 0xfeff ||
    (c >= 0xfff9 && c <= 0xfffb);

/// What the server refuses in shown NDA text (summary, extra terms).
bool hasHiddenChars(String text) =>
    text.runes.any((c) => _isControl(c) || _isFormat(c));
