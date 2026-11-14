/// Server-shaped JSON for job-service contract responses.
Map<String, Object?> contractJson({
  String id = 'c1',
  String status = 'sent',
  int version = 2,
  String rights = 'assignment',
}) => {
  'id': id,
  'job_id': 'j1',
  'proposal_id': 'p1',
  'client_id': 'client-1',
  'freelancer_id': 'f1',
  'status': status,
  'version': version,
  'template': 'contract-v1',
  'rights_kind': rights,
  'license_term_months': 0,
  'territory': 'Việt Nam',
  'field': 'Thiết kế',
  'portfolio': 'allowed',
  'portfolio_days': 0,
  'nda_version': 0,
  'decline_reason': '',
  'cancel_reason': '',
  'terminated_by': '',
  'termination_reason': '',
  'sent_at': '2026-11-12T00:00:00Z',
  'signed_at': null,
  'closed_at': null,
  'created_at': '2026-11-11T00:00:00Z',
  'updated_at': '2026-11-12T00:00:00Z',
};

Map<String, Object?> contractViewJson({
  Map<String, Object?>? contract,
  String myRole = 'freelancer',
  List<Map<String, Object?>> signatures = const [],
  Map<String, Object?>? progress,
  Map<String, Object?>? deliveries,
  Map<String, Object?>? termination,
  List<Map<String, Object?>>? parties,
}) {
  final c = contract ?? contractJson();
  return {
    'contract': c,
    'contract_hash': 'hash-${c['version']}',
    'milestones': [
      {
        'id': 'm1',
        'seq': 1,
        'title': 'Bàn giao logo',
        'amount_vnd': 3000000,
        'due_date': '2030-01-10',
        'review_days': 7,
        'max_revisions': 2,
      },
    ],
    'parties':
        parties ??
        [
          {
            'role': 'client',
            'account_id': 'client-1',
            'legal_name': 'Công ty A',
            'address': 'Hà Nội',
            'background': [],
            'updated_at': '',
          },
        ],
    'signatures': signatures,
    'terms': {},
    'doc_text': 'HỢP ĐỒNG\nĐiều 1.',
    'nda': null,
    'previous': null,
    'job_title': 'Logo quán cà phê',
    'my_role': myRole,
    'termination': termination,
    'progress': progress,
    'deliveries': deliveries,
  };
}
