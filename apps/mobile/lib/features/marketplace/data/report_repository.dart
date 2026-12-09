import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/config/app_prefs.dart';

/// Violation reports on an asset (dispute-service, web `lib/reports.ts`).
List<(String, String)> get violationTypes => [
  ('copyright', tr('Vi phạm bản quyền', 'Copyright infringement')),
  ('trademark', tr('Vi phạm nhãn hiệu', 'Trademark infringement')),
  ('malware', tr('Chứa mã độc', 'Contains malware')),
  ('illegal_content', tr('Nội dung bất hợp pháp', 'Illegal content')),
  ('fraud', tr('Lừa đảo, mô tả sai sự thật', 'Scam or false description')),
  ('other', tr('Khác', 'Other')),
];

const statementMin = 30, statementMax = 5000, reportUrlMax = 2000;

class ReportInput {
  const ReportInput({
    required this.claimType,
    required this.isRightsHolder,
    required this.originalUrl,
    required this.statement,
    required this.goodFaithAck,
  });

  final String claimType, originalUrl, statement;
  final bool isRightsHolder, goodFaithAck;

  Map<String, Object?> toApi() => {
    'claim_type': claimType,
    'is_rights_holder': isRightsHolder,
    'original_url': originalUrl.trim(),
    'statement': statement.trim(),
    'good_faith_ack': goodFaithAck,
  };
}

typedef ReportReceipt = ({String reportId, String status, String? caseNo});

enum ReportFieldError { statement, url, goodFaith }

/// What is wrong with a draft, or null when the server would accept its shape.
ReportFieldError? checkReport(ReportInput r) {
  final n = r.statement.trim().runes.length;
  if (n < statementMin || n > statementMax) return ReportFieldError.statement;
  if (!reportUrlValid(r.originalUrl)) return ReportFieldError.url;
  if (!r.goodFaithAck) return ReportFieldError.goodFaith;
  return null;
}

bool reportUrlValid(String raw) {
  final url = raw.trim();
  if (url.isEmpty) return true;
  final uri = Uri.tryParse(url);
  return uri != null &&
      (uri.scheme == 'http' || uri.scheme == 'https') &&
      uri.host.isNotEmpty &&
      url.length <= reportUrlMax;
}

abstract interface class ReportRepository {
  Future<ReportReceipt> submit(String assetId, ReportInput input);
}

class ApiReportRepository implements ReportRepository {
  const ApiReportRepository(this._api);
  final ApiClient _api;

  @override
  Future<ReportReceipt> submit(String assetId, ReportInput input) => _api.post(
    '/assets/${Uri.encodeComponent(assetId)}/reports',
    body: input.toApi(),
    decode: (d) {
      final m = (d! as Map).cast<String, Object?>();
      final no = m['case_no'];
      return (
        reportId: '${m['report_id'] ?? ''}',
        status: '${m['status'] ?? ''}',
        caseNo: no is String && no.isNotEmpty ? no : null,
      );
    },
  );
}

class PreviewReportRepository implements ReportRepository {
  @override
  Future<ReportReceipt> submit(String assetId, ReportInput input) async =>
      (reportId: 'r1', status: 'received', caseNo: 'VIO-DEMO1');
}

final reportRepositoryProvider = Provider<ReportRepository>(
  (ref) => ref.watch(appConfigProvider).apiConfigured
      ? ApiReportRepository(ref.watch(apiClientProvider))
      : PreviewReportRepository(),
);
