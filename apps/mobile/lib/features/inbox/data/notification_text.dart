import '../../../core/router/route_names.dart';

/// The wording and the screen of a stored notification (T17). The server
/// keeps only `kind` + `data` (all strings, "" when missing); this mirrors
/// web `notificationText` / `notificationTarget`.

const _fieldLabels = {
  'description': 'mô tả',
  'deliverables': 'sản phẩm bàn giao',
  'budget_type': 'ngân sách',
  'budget_min_vnd': 'ngân sách',
  'budget_max_vnd': 'ngân sách',
  'deadline': 'hạn chót',
  'duration_days': 'thời gian',
  'skills': 'kỹ năng',
  'title': 'tiêu đề',
  'category': 'danh mục',
  'project_type': 'loại dự án',
  'level': 'cấp độ',
  'target_audience': 'đối tượng',
  'figma_url': 'link Figma',
  'summary': 'tóm tắt',
};

String _fields(String csv) => {
  for (final f in csv.split(',').where((f) => f.isNotEmpty))
    _fieldLabels[f] ?? f,
}.join(', ');

String _reminder(String kind, String seq, String title) => switch (kind) {
  'plan_missing' => 'Hãy xác nhận ngày bắt đầu cho hợp đồng job “$title”.',
  'start_due' =>
    'Đã tới ngày bắt đầu bạn hẹn cho job “$title” mà chưa có cập nhật — hãy cập nhật tiến độ.',
  'start_overdue' =>
    'Job “$title”: chưa có cập nhật nào sau ngày bắt đầu (cấp 2). Freelancer cần phản hồi.',
  'start_final' =>
    'Job “$title”: freelancer vẫn chưa phản hồi sau ngày bắt đầu (cấp 3). Client có thể chấm dứt hợp đồng và tìm người khác.',
  'milestone_due_soon' =>
    'Milestone $seq của job “$title” sắp đến hạn — hãy cập nhật tiến độ.',
  'milestone_overdue' =>
    'Milestone $seq của job “$title” đã quá hạn. Freelancer hãy ghi lý do trong một lần cập nhật tiến độ.',
  'review_due_soon' =>
    'Milestone $seq của job “$title” sắp hết hạn nghiệm thu — hãy nghiệm thu hoặc yêu cầu sửa.',
  'review_overdue' =>
    'Milestone $seq của job “$title” đã quá hạn nghiệm thu. Client vẫn có thể nghiệm thu hoặc yêu cầu sửa.',
  _ => 'Có nhắc nhở về tiến độ job “$title”.',
};

String notificationText(String kind, Map<String, String> d) {
  String v(String k) => d[k] ?? '';
  final title = v('job_title');
  final version = v('version');
  final seq = v('milestone_seq');
  final someone = v('sender_name').isEmpty
      ? 'Một người dùng'
      : v('sender_name');
  final caller = v('caller_name').isEmpty ? 'một người dùng' : v('caller_name');
  return switch (kind) {
    'chat.call_missed' =>
      v('media') == 'video'
          ? 'Cuộc gọi video nhỡ từ $caller'
          : 'Cuộc gọi nhỡ từ $caller',
    'chat.message' =>
      v('context_title').isNotEmpty
          ? '$someone nhắn tin về "${v('context_title')}"'
          : '$someone đã gửi tin nhắn cho bạn',
    'job.proposal_submitted' => 'Có đề xuất mới cho job “$title”',
    'job.proposal_withdrawn' =>
      'Một freelancer đã rút đề xuất khỏi job “$title”',
    'job.proposal_rejected' =>
      'Đề xuất của bạn cho job “$title” không được chọn',
    'job.invitation_created' => 'Bạn được mời ứng tuyển job “$title”',
    'job.updated' =>
      v('important').isNotEmpty
          ? 'Client đã sửa job “$title”: ${_fields(v('fields'))} — hãy xác nhận lại đề xuất'
          : 'Client đã sửa job “$title”: ${_fields(v('fields'))}',
    'job.nda_version_created' =>
      'Client đã đổi NDA của job “$title” (phiên bản $version). Đọc và ký lại để tiếp tục xem chi tiết.',
    'job.closed' => 'Job “$title” đã đóng, đề xuất của bạn không còn được xét',
    'job.removed_by_moderation' =>
      'Job “$title” đã bị kiểm duyệt gỡ: ${v('reason')}',
    'job.contract_sent' =>
      'Client đã gửi hợp đồng cho job “$title” (phiên bản $version). Hãy đọc, điền thông tin và ký.',
    'job.contract_changed' =>
      'Hợp đồng của job “$title” đã đổi (phiên bản $version). Chữ ký cũ không còn hiệu lực, hãy ký lại.',
    'job.contract_party_signed' =>
      'Bên kia đã ký hợp đồng của job “$title” (phiên bản $version). Đến lượt bạn ký.',
    'job.contract_signed' => 'Hợp đồng của job “$title” đã được hai bên ký.',
    'job.contract_declined' =>
      'Freelancer đã từ chối hợp đồng của job “$title”.',
    'job.contract_cancelled' => 'Hợp đồng của job “$title” đã bị huỷ.',
    'job.contract_terminated' =>
      'Bên kia đã chấm dứt hợp đồng của job “$title”. Bạn có thể gửi giải trình.',
    'job.contract_termination_response' =>
      'Bên kia đã gửi giải trình về việc chấm dứt hợp đồng của job “$title”.',
    'job.contract_start_planned' =>
      'Freelancer đã xác nhận ngày bắt đầu cho job “$title”.',
    'job.contract_progress' => 'Freelancer đã cập nhật tiến độ job “$title”.',
    'job.contract_reminder' ||
    'job.contract_overdue' => _reminder(v('reminder'), seq, title),
    'job.delivery_submitted' =>
      'Freelancer đã nộp milestone $seq (lần ${v('delivery_version')}) của job “$title”. Hãy xem và nghiệm thu.',
    'job.delivery_revision_requested' =>
      'Client yêu cầu sửa milestone $seq (lần ${v('delivery_version')}) của job “$title”.',
    'job.delivery_accepted' =>
      v('auto').isNotEmpty
          ? 'Milestone $seq của job “$title” đã được tự nghiệm thu khi hết hạn nghiệm thu.'
          : 'Client đã nghiệm thu milestone $seq của job “$title”.',
    'job.contract_completed' =>
      'Hợp đồng của job “$title” đã hoàn tất: mọi milestone đã được nghiệm thu.',
    'job.reopened' =>
      v('important').isNotEmpty
          ? 'Job “$title” đã mở lại với ${_fields(v('fields'))} mới — hãy xác nhận lại đề xuất'
          : 'Job “$title” đã mở lại, đề xuất của bạn vẫn đang được xét.',
    'asset.detection_completed' =>
      'Đã có kết quả kiểm tra tài sản (${v('verdict')})',
    'asset.registry_confirmed' =>
      v('error').isNotEmpty
          ? 'Ghi tài sản lên blockchain thất bại: ${v('error')}'
          : 'Tài sản đã được ghi lên blockchain',
    _ => 'Bạn có thông báo mới',
  };
}

/// The mobile route a notification opens; null opens nothing.
String? notificationRoute(String kind, Map<String, String> d) {
  String v(String k) => d[k] ?? '';
  if (kind.startsWith('job.contract_') || kind.startsWith('job.delivery_')) {
    return v('contract_id').isEmpty
        ? RouteNames.jobContracts
        : RouteNames.contractPath(v('contract_id'));
  }
  return switch (kind) {
    'chat.call_missed' || 'chat.message' =>
      v('conversation_id').isEmpty
          ? RouteNames.inbox
          : RouteNames.chatThreadPath(v('conversation_id')),
    'job.proposal_submitted' ||
    'job.proposal_withdrawn' ||
    'job.removed_by_moderation' => RouteNames.jobManage,
    'job.closed' => RouteNames.jobList,
    'job.proposal_rejected' ||
    'job.updated' ||
    'job.reopened' ||
    'job.invitation_created' => RouteNames.jobApplications,
    'job.nda_version_created' =>
      v('job_id').isEmpty
          ? RouteNames.jobList
          : RouteNames.jobDetailPath(v('job_id')),
    'asset.detection_completed' ||
    'asset.registry_confirmed' => RouteNames.myAssets,
    _ => null,
  };
}
