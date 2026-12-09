import '../../../core/utils/formatters.dart';
import '../../../core/router/route_names.dart';
import '../../../core/config/app_prefs.dart';

/// The wording and the screen of a stored notification (T17). The server
/// keeps only `kind` + `data` (all strings, "" when missing); this mirrors
/// web `notificationText` / `notificationTarget`.

Map<String, String> get _fieldLabels => {
  'description': tr('mô tả', 'description'),
  'deliverables': tr('sản phẩm bàn giao', 'deliverables'),
  'budget_type': tr('ngân sách', 'budget'),
  'budget_min_vnd': tr('ngân sách', 'budget'),
  'budget_max_vnd': tr('ngân sách', 'budget'),
  'deadline': tr('hạn chót', 'deadline'),
  'duration_days': tr('thời gian', 'duration'),
  'skills': tr('kỹ năng', 'skills'),
  'title': tr('tiêu đề', 'title'),
  'category': tr('danh mục', 'category'),
  'project_type': tr('loại dự án', 'project type'),
  'level': tr('cấp độ', 'level'),
  'target_audience': tr('đối tượng', 'audience'),
  'figma_url': 'link Figma',
  'summary': tr('tóm tắt', 'summary'),
};

String _fields(String csv) => {
  for (final f in csv.split(',').where((f) => f.isNotEmpty))
    _fieldLabels[f] ?? f,
}.join(', ');

String _reminder(String kind, String seq, String title) => switch (kind) {
  'plan_missing' => tr(
    'Hãy xác nhận ngày bắt đầu cho hợp đồng job “$title”.',
    'Please confirm the start date for the contract of job “$title”.',
  ),
  'start_due' => tr(
    'Đã tới ngày bắt đầu bạn hẹn cho job “$title” mà chưa có cập nhật — hãy cập nhật tiến độ.',
    'The start date you set for job “$title” has come with no update — please post a progress update.',
  ),
  'start_overdue' => tr(
    'Job “$title”: chưa có cập nhật nào sau ngày bắt đầu (cấp 2). Freelancer cần phản hồi.',
    'Job “$title”: no update since the start date (level 2). The freelancer needs to respond.',
  ),
  'start_final' => tr(
    'Job “$title”: freelancer vẫn chưa phản hồi sau ngày bắt đầu (cấp 3). Client có thể chấm dứt hợp đồng và tìm người khác.',
    'Job “$title”: the freelancer still has not responded since the start date (level 3). The client can end the contract and find someone else.',
  ),
  'milestone_due_soon' => tr(
    'Milestone $seq của job “$title” sắp đến hạn — hãy cập nhật tiến độ.',
    'Milestone $seq of job “$title” is due soon — please post a progress update.',
  ),
  'milestone_overdue' => tr(
    'Milestone $seq của job “$title” đã quá hạn. Freelancer hãy ghi lý do trong một lần cập nhật tiến độ.',
    'Milestone $seq of job “$title” is overdue. The freelancer should give the reason in a progress update.',
  ),
  'review_due_soon' => tr(
    'Milestone $seq của job “$title” sắp hết hạn nghiệm thu — hãy nghiệm thu hoặc yêu cầu sửa.',
    'The review period for milestone $seq of job “$title” ends soon — accept it or request changes.',
  ),
  'review_overdue' => tr(
    'Milestone $seq của job “$title” đã quá hạn nghiệm thu. Client vẫn có thể nghiệm thu hoặc yêu cầu sửa.',
    'The review period for milestone $seq of job “$title” is over. The client can still accept or request changes.',
  ),
  _ => tr(
    'Có nhắc nhở về tiến độ job “$title”.',
    'There is a progress reminder for job “$title”.',
  ),
};

/// Disputes and violations: enums and the case number only, never a message
/// or a rationale (notification-service build_dispute.go).
String _caseNotice(String kind, Map<String, String> d) {
  String v(String k) => d[k] ?? '';
  final no = v('case_no');
  final buyer = v('role') == 'buyer';
  final system = v('case_kind') == 'system_dispute';
  final postRelease = v('case_kind') == 'post_release';
  final favorBuyer = v('outcome') == 'favor_buyer';
  return switch (kind) {
    'dispute.opened' when postRelease => tr(
      'Người mua báo lỗi sau khi đơn đã hoàn tất ($no). Hãy trả lời trước hạn: hoàn tiền, đề nghị sửa hoặc phản bác.',
      'The buyer reported a problem after the order completed ($no). Reply before the deadline: refund, offer a fix or contest.',
    ),
    'dispute.opened' => tr(
      'Một đơn hàng của bạn bị khiếu nại ($no). Hãy trả lời trước hạn: hoàn tiền, đề nghị sửa hoặc phản bác.',
      'One of your orders has a claim ($no). Reply before the deadline: refund, offer a fix or contest.',
    ),
    'dispute.seller_responded' => switch (v('action')) {
      'accept_refund' => tr(
        'Người bán đồng ý hoàn tiền cho khiếu nại $no.',
        'The seller agreed to refund claim $no.',
      ),
      'offer' => tr(
        'Người bán đề nghị sửa lỗi cho khiếu nại $no. Hãy đồng ý hoặc từ chối trước hạn.',
        'The seller offered a fix for claim $no. Accept or decline before the deadline.',
      ),
      'contest' => tr(
        'Người bán phản bác khiếu nại $no; vụ được chuyển cho kiểm duyệt xem xét.',
        'The seller contested claim $no; the case went to moderation.',
      ),
      _ => tr(
        'Người bán đã trả lời khiếu nại $no.',
        'The seller replied to claim $no.',
      ),
    },
    'dispute.escalated' when v('seller_silent').isNotEmpty =>
      buyer
          ? tr(
              'Người bán không trả lời đúng hạn; khiếu nại $no được chuyển cho kiểm duyệt.',
              'The seller did not reply in time; claim $no went to moderation.',
            )
          : tr(
              'Bạn chưa trả lời khiếu nại $no đúng hạn; vụ đã được chuyển cho kiểm duyệt.',
              'You did not reply to claim $no in time; the case went to moderation.',
            ),
    'dispute.escalated' => tr(
      'Khiếu nại $no được chuyển cho kiểm duyệt xem xét.',
      'Claim $no went to moderation.',
    ),
    'dispute.decided' when system =>
      buyer
          ? tr(
              'Tài sản bạn mua đã bị gỡ vì vi phạm; đơn sẽ được hoàn tiền khi hết thời hạn kháng cáo ($no).',
              'An asset you bought was removed for a violation; the order is refunded when the appeal period ends ($no).',
            )
          : tr(
              'Một đơn của tài sản bị gỡ sẽ được hoàn cho người mua khi hết thời hạn kháng cáo ($no).',
              'An order for a removed asset is refunded to the buyer when the appeal period ends ($no).',
            ),
    'dispute.decided' =>
      favorBuyer == buyer
          ? tr(
              'Có quyết định cho vụ $no: bạn thắng. Quyết định có hiệu lực khi hết thời hạn kháng cáo.',
              'Case $no has a decision: you won. It takes effect when the appeal period ends.',
            )
          : tr(
              'Có quyết định cho vụ $no: bạn không thắng. Bạn có thể kháng cáo một lần, kèm bằng chứng mới, trước khi hết hạn.',
              'Case $no has a decision: you did not win. You can appeal once, with new evidence, before the deadline.',
            ),
    'dispute.appealed' => tr(
      'Bên kia đã kháng cáo quyết định của vụ $no; một quản trị viên khác sẽ xét lại.',
      'The other party appealed the decision on case $no; another admin will review it.',
    ),
    'dispute.resolved' when postRelease =>
      favorBuyer
          ? tr(
              'Yêu cầu báo lỗi sau mua $no được chấp nhận; khoản hoàn đang được xử lý.',
              'After-purchase report $no was accepted; the refund is being processed.',
            )
          : tr(
              'Yêu cầu báo lỗi sau mua $no không được chấp nhận; vụ đã kết thúc.',
              'After-purchase report $no was not accepted; the case is closed.',
            ),
    'dispute.resolved' =>
      favorBuyer
          ? tr(
              'Vụ $no đã kết thúc: người mua được hoàn tiền.',
              'Case $no is closed: the buyer gets a refund.',
            )
          : tr(
              'Vụ $no đã kết thúc: tiền được giải ngân cho người bán.',
              'Case $no is closed: the money is paid out to the seller.',
            ),
    'dispute.withdrawn' when postRelease => tr(
      'Người mua đã rút yêu cầu báo lỗi sau mua $no.',
      'The buyer withdrew after-purchase report $no.',
    ),
    'dispute.withdrawn' =>
      system
          ? tr(
              'Vụ vi phạm liên quan đã được xét lại; yêu cầu hoàn tiền $no bị huỷ, đơn trở lại bình thường.',
              'The related violation case was reviewed again; refund request $no is cancelled and the order is back to normal.',
            )
          : tr(
              'Người mua đã rút khiếu nại $no; đơn trở lại thời gian khiếu nại.',
              'The buyer withdrew claim $no; the order is back in its claim period.',
            ),
    'violation.frozen' => tr(
      'Tài sản của bạn tạm ngừng bán trong lúc kiểm duyệt xem xét báo cáo vi phạm ($no).',
      'Your asset is paused while moderation reviews a violation report ($no).',
    ),
    'violation.unfrozen' => tr(
      'Tài sản của bạn đã được mở bán lại ($no).',
      'Your asset is on sale again ($no).',
    ),
    'violation.rejected' => tr(
      'Báo cáo vi phạm về tài sản của bạn đã bị bác ($no).',
      'The violation report about your asset was dismissed ($no).',
    ),
    'violation.enforced' => tr(
      'Tài sản của bạn đã bị gỡ vì vi phạm ($no). Bạn có thể kháng cáo một lần trước khi hết hạn.',
      'Your asset was removed for a violation ($no). You can appeal once before the deadline.',
    ),
    'violation.closed' => tr(
      'Vụ vi phạm $no đã khép lại; quyết định gỡ tài sản có hiệu lực.',
      'Violation case $no is closed; the removal stands.',
    ),
    'violation.restored' => tr(
      'Kháng cáo thành công: tài sản của bạn được khôi phục ($no) và có thể đăng bán lại.',
      'Appeal won: your asset is restored ($no) and can be listed again.',
    ),
    _ => tr('Có cập nhật cho vụ $no.', 'Case $no has an update.'),
  };
}

String _planName(String code) => switch (code) {
  'pro' => 'Pro',
  'plus' => 'Plus',
  'free' => 'Free',
  _ => '',
};

String _day(String iso) => switch (DateTime.tryParse(iso)) {
  final at? => formatDate(at.toLocal()),
  null => '',
};

String notificationText(String kind, Map<String, String> d) {
  String v(String k) => d[k] ?? '';
  if (kind.startsWith('dispute.') || kind.startsWith('violation.')) {
    return _caseNotice(kind, d);
  }
  final title = v('job_title');
  final version = v('version');
  final seq = v('milestone_seq');
  final someone = v('sender_name').isEmpty
      ? tr('Một người dùng', 'Someone')
      : v('sender_name');
  final caller = v('caller_name').isEmpty
      ? tr('một người dùng', 'someone')
      : v('caller_name');
  return switch (kind) {
    'chat.call_missed' =>
      v('media') == 'video'
          ? tr(
              'Cuộc gọi video nhỡ từ $caller',
              'Missed video call from $caller',
            )
          : tr('Cuộc gọi nhỡ từ $caller', 'Missed call from $caller'),
    'chat.message' =>
      v('context_title').isNotEmpty
          ? tr(
              '$someone nhắn tin về "${v('context_title')}"',
              '$someone sent a message about "${v('context_title')}"',
            )
          : tr(
              '$someone đã gửi tin nhắn cho bạn',
              '$someone sent you a message',
            ),
    'job.proposal_submitted' => tr(
      'Có đề xuất mới cho job “$title”',
      'New proposal for job “$title”',
    ),
    'job.proposal_withdrawn' => tr(
      'Một freelancer đã rút đề xuất khỏi job “$title”',
      'A freelancer withdrew a proposal from job “$title”',
    ),
    'job.proposal_rejected' => tr(
      'Đề xuất của bạn cho job “$title” không được chọn',
      'Your proposal for job “$title” was not picked',
    ),
    'job.invitation_created' => tr(
      'Bạn được mời ứng tuyển job “$title”',
      'You were invited to apply to job “$title”',
    ),
    'job.updated' =>
      v('important').isNotEmpty
          ? tr(
              'Client đã sửa job “$title”: ${_fields(v('fields'))} — hãy xác nhận lại đề xuất',
              'The client edited job “$title”: ${_fields(v('fields'))} — please reconfirm your proposal',
            )
          : tr(
              'Client đã sửa job “$title”: ${_fields(v('fields'))}',
              'The client edited job “$title”: ${_fields(v('fields'))}',
            ),
    'job.nda_version_created' => tr(
      'Client đã đổi NDA của job “$title” (phiên bản $version). Đọc và ký lại để tiếp tục xem chi tiết.',
      'The client changed the NDA of job “$title” (version $version). Read and sign it again to keep seeing the details.',
    ),
    'job.closed' => tr(
      'Job “$title” đã đóng, đề xuất của bạn không còn được xét',
      'Job “$title” closed; your proposal is no longer considered',
    ),
    'job.removed_by_moderation' => tr(
      'Job “$title” đã bị kiểm duyệt gỡ: ${v('reason')}',
      'Job “$title” was removed by moderation: ${v('reason')}',
    ),
    'job.contract_sent' => tr(
      'Client đã gửi hợp đồng cho job “$title” (phiên bản $version). Hãy đọc, điền thông tin và ký.',
      'The client sent the contract for job “$title” (version $version). Read it, fill in your details and sign.',
    ),
    'job.contract_changed' => tr(
      'Hợp đồng của job “$title” đã đổi (phiên bản $version). Chữ ký cũ không còn hiệu lực, hãy ký lại.',
      'The contract for job “$title” changed (version $version). Old signatures no longer count, please sign again.',
    ),
    'job.contract_party_signed' => tr(
      'Bên kia đã ký hợp đồng của job “$title” (phiên bản $version). Đến lượt bạn ký.',
      'The other party signed the contract for job “$title” (version $version). Your turn to sign.',
    ),
    'job.contract_signed' => tr(
      'Hợp đồng của job “$title” đã được hai bên ký.',
      'Both parties signed the contract for job “$title”.',
    ),
    'job.contract_declined' => tr(
      'Freelancer đã từ chối hợp đồng của job “$title”.',
      'The freelancer declined the contract for job “$title”.',
    ),
    'job.contract_cancelled' => tr(
      'Hợp đồng của job “$title” đã bị huỷ.',
      'The contract for job “$title” was cancelled.',
    ),
    'job.contract_terminated' => tr(
      'Bên kia đã chấm dứt hợp đồng của job “$title”. Bạn có thể gửi giải trình.',
      'The other party ended the contract for job “$title”. You can send a response.',
    ),
    'job.contract_termination_response' => tr(
      'Bên kia đã gửi giải trình về việc chấm dứt hợp đồng của job “$title”.',
      'The other party sent a response about ending the contract for job “$title”.',
    ),
    'job.contract_start_planned' => tr(
      'Freelancer đã xác nhận ngày bắt đầu cho job “$title”.',
      'The freelancer confirmed the start date for job “$title”.',
    ),
    'job.contract_progress' => tr(
      'Freelancer đã cập nhật tiến độ job “$title”.',
      'The freelancer posted a progress update for job “$title”.',
    ),
    'job.contract_reminder' ||
    'job.contract_overdue' => _reminder(v('reminder'), seq, title),
    'job.delivery_submitted' => tr(
      'Freelancer đã nộp milestone $seq (lần ${v('delivery_version')}) của job “$title”. Hãy xem và nghiệm thu.',
      'The freelancer submitted milestone $seq (version ${v('delivery_version')}) of job “$title”. Please review and accept it.',
    ),
    'job.delivery_revision_requested' => tr(
      'Client yêu cầu sửa milestone $seq (lần ${v('delivery_version')}) của job “$title”.',
      'The client requested changes to milestone $seq (version ${v('delivery_version')}) of job “$title”.',
    ),
    'job.delivery_accepted' =>
      v('auto').isNotEmpty
          ? tr(
              'Milestone $seq của job “$title” đã được tự nghiệm thu khi hết hạn nghiệm thu.',
              'Milestone $seq of job “$title” was auto-accepted when the review period ended.',
            )
          : tr(
              'Client đã nghiệm thu milestone $seq của job “$title”.',
              'The client accepted milestone $seq of job “$title”.',
            ),
    'job.contract_completed' => tr(
      'Hợp đồng của job “$title” đã hoàn tất: mọi milestone đã được nghiệm thu.',
      'The contract for job “$title” is complete: every milestone was accepted.',
    ),
    'job.reopened' =>
      v('important').isNotEmpty
          ? tr(
              'Job “$title” đã mở lại với ${_fields(v('fields'))} mới — hãy xác nhận lại đề xuất',
              'Job “$title” reopened with a new ${_fields(v('fields'))} — please reconfirm your proposal',
            )
          : tr(
              'Job “$title” đã mở lại, đề xuất của bạn vẫn đang được xét.',
              'Job “$title” reopened; your proposal is still being considered.',
            ),
    'asset.detection_completed' => tr(
      'Đã có kết quả kiểm tra tài sản (${v('verdict')})',
      'The asset check result is ready (${v('verdict')})',
    ),
    'asset.registry_confirmed' =>
      v('error').isNotEmpty
          ? tr(
              'Ghi tài sản lên blockchain thất bại: ${v('error')}',
              'Recording the asset on the blockchain failed: ${v('error')}',
            )
          : tr(
              'Tài sản đã được ghi lên blockchain',
              'The asset was recorded on the blockchain',
            ),
    // Plans (ADR-048 §8). Mobile never invites a payment (ADR-055).
    'billing.renewal_due' => tr(
      'Gói ${_planName(v('plan'))} hết hạn ngày ${_day(v('period_end'))}. Sau ngày này tài khoản về gói Free.',
      'The ${_planName(v('plan'))} plan expires on ${_day(v('period_end'))}. After that the account moves to the Free plan.',
    ),
    'billing.subscription.activated' =>
      v('change') == 'renewed'
          ? tr(
              'Gói ${_planName(v('plan'))} được dùng tới ${_day(v('period_end'))}.',
              'The ${_planName(v('plan'))} plan is active until ${_day(v('period_end'))}.',
            )
          : tr(
              'Gói ${_planName(v('plan'))} đã kích hoạt, dùng tới ${_day(v('period_end'))}.',
              'The ${_planName(v('plan'))} plan is now active, until ${_day(v('period_end'))}.',
            ),
    'billing.subscription.expired' => tr(
      'Gói ${_planName(v('plan'))} đã hết hạn, tài khoản về gói Free. Dự án đang mở vẫn giữ nguyên.',
      'The ${_planName(v('plan'))} plan expired and the account moved to the Free plan. Open projects stay as they are.',
    ),
    'billing.payment_mismatch' => tr(
      'Khoản chuyển gần đây không khớp hoá đơn. Prova sẽ kiểm tra và xử lý.',
      'A recent transfer does not match the invoice. Prova will check and sort it out.',
    ),
    'wallet.topup.sent' => tr(
      'Đã gửi token thử nghiệm tới ví của bạn.',
      'Test tokens were sent to your wallet.',
    ),
    'wallet.topup.failed' => tr(
      'Nạp token thử nghiệm không thành công.',
      'The test token top-up failed.',
    ),
    _ => tr('Bạn có thông báo mới', 'You have a new notification'),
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
  if (kind.startsWith('dispute.') || kind.startsWith('violation.')) {
    return v('case_no').isEmpty
        ? RouteNames.cases
        : RouteNames.casePath(v('case_no'));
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
    'wallet.topup.sent' || 'wallet.topup.failed' => RouteNames.wallet,
    _ when kind.startsWith('billing.') => RouteNames.billing,
    _ => null,
  };
}
