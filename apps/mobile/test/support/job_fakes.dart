/// Server-shaped JSON for job-service responses.
Map<String, Object?> jobJson({
  String id = 'j1',
  String status = 'open',
  String title = 'Thiết kế logo cho quán cà phê',
  String visibility = 'public',
  String summary = '',
  String description = 'Mô tả đủ dài cho job thiết kế logo.',
  List<String> skills = const ['Figma', 'Illustrator'],
  String clientId = 'client-1',
}) => {
  'id': id,
  'client_id': clientId,
  'status': status,
  'title': title,
  'category': 'design',
  'project_type': 'one_time',
  'level': 'intermediate',
  'skills': skills,
  'description': description,
  'deliverables': ['Logo'],
  'target_audience': '',
  'figma_url': '',
  'budget_type': 'range',
  'budget_min_vnd': 1000000,
  'budget_max_vnd': 3000000,
  'duration_days': 14,
  'deadline': '2030-01-31',
  'visibility': visibility,
  'summary': summary,
  'nda_penalty_vnd': visibility == 'nda' ? 20000000 : 0,
  'nda_template': '',
  'close_reason': '',
  'published_at': '2026-11-10T00:00:00Z',
  'closed_at': null,
  'created_at': '2026-11-09T00:00:00Z',
};

Map<String, Object?> jobViewJson(
  Map<String, Object?> job, {
  String access = 'full',
  int applicants = 0,
  List<Map<String, Object?>> attachments = const [],
}) => {
  'job': job,
  'attachments': attachments,
  'applicants_count': applicants,
  'access': access,
};

Map<String, Object?> proposalJson(
  String id, {
  String jobId = 'j1',
  String freelancerId = 'f1',
  String status = 'submitted',
  int? reconfirm,
  String clientStatus = 'new',
}) => {
  'id': id,
  'job_id': jobId,
  'freelancer_id': freelancerId,
  'price_vnd': 2000000,
  'days': 10,
  'cover_letter': 'Tôi có kinh nghiệm thiết kế logo cho nhiều quán cà phê.',
  'status': status,
  'client_status': clientStatus,
  'reconfirm_revision': reconfirm,
  'reconfirmed_at': null,
  'created_at': '2026-11-11T00:00:00Z',
};

Map<String, Object?> myProposalJson(
  String id, {
  String status = 'submitted',
  String jobStatus = 'open',
  bool rejected = false,
  bool terminated = false,
  int? reconfirm,
}) => {
  'proposal': proposalJson(id, status: status, reconfirm: reconfirm),
  'job_title': 'Job $id',
  'job_status': jobStatus,
  'rejected': rejected,
  'ended_by_termination': terminated,
};

Map<String, Object?> attachmentJson(
  String id, {
  String scan = 'pending',
  String filename = 'brief.pdf',
  String mime = 'application/pdf',
}) => {
  'id': id,
  'job_id': 'j1',
  'filename': filename,
  'size_bytes': 5,
  'mime_type': mime,
  'scan_status': scan,
  'reject_reason': '',
};
