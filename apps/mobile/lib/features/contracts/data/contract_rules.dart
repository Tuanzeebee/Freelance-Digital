import '../../jobs/data/job_draft.dart';
import 'contract_models.dart';
import '../../../core/config/app_prefs.dart';

/// Field rules of the contract forms, as web `lib/contracts.ts` /
/// `lib/deliveries.ts` (which mirror job-service): same keys, first message
/// per field wins. Dates are YYYY-MM-DD in Vietnam time.

String ymd(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

String vnTodayYmd(DateTime now) => ymd(vnToday(now));

String addDaysYmd(String day, int n) =>
    ymd(DateTime.parse('${day}T00:00:00Z').add(Duration(days: n)));

bool validYmd(String s) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(s);
  if (m == null) return false;
  final d = DateTime.utc(int.parse(m[1]!), int.parse(m[2]!), int.parse(m[3]!));
  return ymd(d) == s;
}

/// dd/mm/yyyy of a YYYY-MM-DD day.
String dmy(String day) => day.isEmpty ? '—' : day.split('-').reversed.join('/');

class _Checker {
  final e = <String, String>{};
  void fail(String k, String m) => e[k] ??= m;

  /// Text that goes into the signed document.
  void signed(String k, String v, int lo, int hi) {
    final n = v.trim().runes.length;
    if (hasHiddenChars(v)) {
      fail(
        k,
        tr(
          'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn',
          'Contains control or hidden formatting characters',
        ),
      );
    } else if (n < lo) {
      fail(k, tr('Bắt buộc', 'Required'));
    } else if (n > hi) {
      fail(k, tr('Tối đa $hi ký tự', 'At most $hi characters'));
    }
  }

  void range(String k, int v, int lo, int hi) {
    if (v < lo || v > hi) {
      fail(
        k,
        tr(
          'Từ ${_group(lo)} đến ${_group(hi)}',
          'From ${_group(lo)} to ${_group(hi)}',
        ),
      );
    }
  }
}

String _group(int v) =>
    v.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.');

Map<String, String> validateTerms(ContractTermsInput c, DateTime now) {
  final k = _Checker();
  if (c.rightsKind != 'assignment') {
    k.range('license_term_months', c.licenseTermMonths, 1, 120);
  }
  k.signed('territory', c.territory, 1, 100);
  k.signed('field', c.field, 0, 200);
  if (c.portfolio == 'after_days') {
    k.range('portfolio_days', c.portfolioDays, 1, 365);
  }
  if (c.milestones.isEmpty || c.milestones.length > 5) {
    k.fail('milestones', tr('Từ 1 đến 5 milestone', '1 to 5 milestones'));
  }
  final today = vnTodayYmd(now);
  final last = addDaysYmd(today, 730);
  var prev = '';
  for (final (i, m) in c.milestones.indexed) {
    String f(String name) => 'milestones.$i.$name';
    k.signed(f('title'), m.title, 1, 120);
    k.range(f('amount_vnd'), m.amountVnd, 100000, 2000000000);
    if (!validYmd(m.dueDate)) {
      k.fail(f('due_date'), tr('Chọn ngày', 'Pick a date'));
    } else if (m.dueDate.compareTo(today) < 0 ||
        m.dueDate.compareTo(last) > 0) {
      k.fail(
        f('due_date'),
        tr('Từ hôm nay đến 730 ngày tới', 'From today up to 730 days ahead'),
      );
    } else if (m.dueDate.compareTo(prev) < 0) {
      k.fail(
        f('due_date'),
        tr(
          'Không được sớm hơn milestone trước',
          'Cannot be earlier than the previous milestone',
        ),
      );
    } else {
      prev = m.dueDate;
    }
    k.range(f('review_days'), m.reviewDays, 3, 14);
    k.range(f('max_revisions'), m.maxRevisions, 0, 3);
  }
  return k.e;
}

Map<String, String> validateParty(String legalName, String address) {
  final k = _Checker()
    ..signed('legal_name', legalName, 1, 200)
    ..signed('address', address, 1, 300);
  return k.e;
}

const maxTerminationText = 500;

Map<String, String> validateTermination(
  PartyRole role,
  String code,
  String explanation,
) {
  final k = _Checker();
  if (!reasonsFor(role).any((r) => r.code == code)) {
    k.fail('reason_code', tr('Chọn một lý do', 'Pick a reason'));
  }
  k.signed('explanation', explanation, 1, maxTerminationText);
  return k.e;
}

Map<String, String> validateReason(
  String text,
  int max, {
  String key = 'reason',
}) => (_Checker()..signed(key, text, 1, max)).e;

/// https with a host, no user:password, at most 500 characters. Never
/// fetched.
bool httpsLinkOk(String l) {
  if (l.isEmpty || l.length > 500) return false;
  final u = Uri.tryParse(l);
  return u != null &&
      u.scheme == 'https' &&
      u.host.isNotEmpty &&
      u.userInfo.isEmpty;
}

const maxProgressNote = 500, maxProgressLinks = 3;

Map<String, String> validateStartPlan(
  String date,
  String note,
  String min,
  String max,
) {
  final k = _Checker();
  if (!validYmd(date) || date.compareTo(min) < 0 || date.compareTo(max) > 0) {
    k.fail(
      'start_date',
      tr(
        'Chọn ngày từ ${dmy(min)} đến ${dmy(max)}',
        'Pick a date from ${dmy(min)} to ${dmy(max)}',
      ),
    );
  }
  k.signed('note', note, 0, maxProgressNote);
  return k.e;
}

Map<String, String> validateProgress(
  String note,
  String? expected,
  List<String> links,
  DateTime now,
) {
  final k = _Checker()..signed('note', note, 1, maxProgressNote);
  if (links.length > maxProgressLinks) {
    k.fail(
      'links',
      tr('Tối đa $maxProgressLinks link', 'At most $maxProgressLinks links'),
    );
  }
  for (final l in links) {
    if (!httpsLinkOk(l)) {
      k.fail(
        'links',
        tr(
          'Phải là link https có tên miền',
          'Must be an https link with a domain',
        ),
      );
    }
  }
  final today = vnTodayYmd(now);
  if (expected != null &&
      (!validYmd(expected) ||
          expected.compareTo(today) < 0 ||
          expected.compareTo(addDaysYmd(today, 365)) > 0)) {
    k.fail(
      'expected_date',
      tr(
        'Chọn ngày từ hôm nay tới một năm nữa',
        'Pick a date between today and one year from now',
      ),
    );
  }
  return k.e;
}

const maxDeliveryNote = 2000,
    maxDeliveryLinks = 5,
    maxDeliveryFiles = 10,
    maxRevisionReason = 1000;

/// The brief allowlist without .zip (D22).
const deliveryExtensions = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'docx'];

Map<String, String> validateDelivery(
  String note,
  List<String> links,
  int files,
) {
  final k = _Checker()..signed('note', note, 1, maxDeliveryNote);
  if (links.length > maxDeliveryLinks) {
    k.fail(
      'links',
      tr('Tối đa $maxDeliveryLinks link', 'At most $maxDeliveryLinks links'),
    );
  }
  for (final l in links) {
    if (!httpsLinkOk(l.trim())) {
      k.fail(
        'links',
        tr(
          'Phải là link https có tên miền',
          'Must be an https link with a domain',
        ),
      );
    }
  }
  if (files > maxDeliveryFiles) {
    k.fail(
      'file_ids',
      tr('Tối đa $maxDeliveryFiles file', 'At most $maxDeliveryFiles files'),
    );
  }
  if (links.isEmpty && files == 0) {
    k.fail(
      'file_ids',
      tr(
        'Thêm ít nhất một file hoặc một link',
        'Add at least one file or link',
      ),
    );
  }
  return k.e;
}
