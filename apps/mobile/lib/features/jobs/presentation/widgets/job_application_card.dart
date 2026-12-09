import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../shared/widgets/app_text.dart';
import '../../../home/presentation/widgets/home_icons.dart';
import '../../data/job_models.dart';
import '../../../../core/config/app_prefs.dart';

extension ProposalAppearance on ProposalState {
  IconData get icon => switch (this) {
    ProposalState.sent => HomeIcons.clock,
    ProposalState.reconfirm => Icons.update_rounded,
    ProposalState.rejected => HomeIcons.circleX,
    ProposalState.withdrawn => HomeIcons.x,
    ProposalState.contract => HomeIcons.circleCheck,
  };

  Color get ink => switch (this) {
    ProposalState.sent => AppColors.primary,
    ProposalState.reconfirm => Color.alphaBlend(
      AppColors.gradientDarkStart.withValues(alpha: .35),
      AppColors.warning,
    ),
    ProposalState.rejected => Color.alphaBlend(
      AppColors.gradientDarkStart.withValues(alpha: .28),
      AppColors.error,
    ),
    ProposalState.withdrawn => AppColors.textSecondary,
    ProposalState.contract => Color.alphaBlend(
      AppColors.gradientDarkStart.withValues(alpha: .40),
      AppColors.success,
    ),
  };

  Color get tint => switch (this) {
    ProposalState.sent => AppColors.primary.withValues(alpha: .08),
    ProposalState.reconfirm => AppColors.warning.withValues(alpha: .12),
    ProposalState.rejected => AppColors.error.withValues(alpha: .10),
    ProposalState.withdrawn => AppColors.textSecondary.withValues(alpha: .08),
    ProposalState.contract => AppColors.verifiedBg,
  };

  /// Only a live proposal can be withdrawn.
  bool get canWithdraw =>
      this == ProposalState.sent || this == ProposalState.reconfirm;
}

/// The badge text: a terminated contract is named as such (ADR-019).
String proposalBadge(MyProposal m) => m.endedByTermination
    ? tr('Hợp đồng đã chấm dứt', 'Contract terminated')
    : m.state.label;

String elapsed(DateTime? date) {
  if (date == null) return '—';
  final days = DateTime.now().difference(date).inDays;
  if (days >= 7) {
    return tr(
      '${days ~/ 7} tuần trước',
      days < 14 ? '1 week ago' : '${days ~/ 7} weeks ago',
    );
  }
  if (days > 0) {
    return tr('$days ngày trước', days == 1 ? '1 day ago' : '$days days ago');
  }
  return tr('Hôm nay', 'Today');
}

ButtonStyle _outlined() => OutlinedButton.styleFrom(
  foregroundColor: AppColors.primary,
  minimumSize: const Size(44, 31),
  visualDensity: const VisualDensity(vertical: -1),
  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 6),
  textStyle: AppTypography.labelMD,
  side: const BorderSide(color: AppColors.primary),
  shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
);

ButtonStyle _danger() => TextButton.styleFrom(
  backgroundColor: ProposalState.rejected.tint,
  foregroundColor: ProposalState.rejected.ink,
  minimumSize: const Size(44, 31),
  visualDensity: const VisualDensity(vertical: -1),
  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 6),
  textStyle: AppTypography.labelMD,
  shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
);

/// The card frame shared by proposals and invitations.
class _CardFrame extends StatelessWidget {
  const _CardFrame({
    required this.title,
    required this.subtitle,
    required this.badge,
    required this.since,
    required this.body,
    required this.actions,
  });

  final String title, subtitle, since;
  final Widget badge;
  final List<Widget> body, actions;

  @override
  Widget build(BuildContext context) {
    final identity = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _JobMark(),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AppText(
                title,
                style: AppTypography.sized(12, base: AppTypography.headingMD),
                weight: FontWeight.w800,
              ),
              const SizedBox(height: 2),
              AppText(
                subtitle,
                style: AppTypography.sized(11, base: AppTypography.bodySM),
              ),
            ],
          ),
        ),
      ],
    );
    final statusBlock = Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        badge,
        const SizedBox(height: 3),
        AppText(
          since,
          style: AppTypography.sized(11, base: AppTypography.bodySM),
          align: TextAlign.end,
        ),
      ],
    );
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 10, 10, 2),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: AppRadius.cardMD,
        border: Border.all(color: AppColors.primary.withValues(alpha: .09)),
        boxShadow: AppShadows.card,
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final scale = MediaQuery.textScalerOf(context).scale(1);
          final compact = constraints.maxWidth < 305 || scale > 1.25;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (compact) ...[
                identity,
                const SizedBox(height: 5),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: statusBlock,
                ),
              ] else
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: identity),
                    const SizedBox(width: 5),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 126),
                      child: statusBlock,
                    ),
                  ],
                ),
              const SizedBox(height: 5),
              ...body,
              const SizedBox(height: 2),
              Row(
                children: [
                  for (final (i, action) in actions.indexed) ...[
                    if (i > 0) const SizedBox(width: 7),
                    Expanded(child: action),
                  ],
                ],
              ),
            ],
          );
        },
      ),
    );
  }
}

Widget statusBadge(String label, IconData icon, Color ink, Color tint) =>
    DecoratedBox(
      decoration: BoxDecoration(color: tint, borderRadius: AppRadius.chip),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
        child: _IconLabel(icon, label, color: ink),
      ),
    );

/// One of my proposals (X9).
class JobApplicationCard extends StatelessWidget {
  const JobApplicationCard({
    super.key,
    required this.application,
    required this.onView,
    this.onWithdraw,
    this.onReconfirm,
  });

  final MyProposal application;
  final VoidCallback onView;
  final VoidCallback? onWithdraw, onReconfirm;

  @override
  Widget build(BuildContext context) {
    final p = application.proposal;
    final state = application.state;
    return _CardFrame(
      title: application.jobTitle,
      subtitle: application.jobStatus == JobStatus.open
          ? tr('Job đang mở', 'Open job')
          : tr('Job đã đóng', 'Closed job'),
      badge: statusBadge(
        proposalBadge(application),
        state.icon,
        state.ink,
        state.tint,
      ),
      since: tr(
        'Ứng tuyển: ${elapsed(p.createdAt)}',
        'Applied: ${elapsed(p.createdAt)}',
      ),
      body: [
        Wrap(
          spacing: 14,
          runSpacing: 6,
          children: [
            _IconLabel(HomeIcons.tag, formatVnd(p.priceVnd)),
            _IconLabel(
              HomeIcons.calendar,
              tr('${p.days} ngày', '${p.days} days'),
            ),
          ],
        ),
        const SizedBox(height: 5),
      ],
      actions: [
        if (onReconfirm != null)
          FilledButton.icon(
            onPressed: onReconfirm,
            icon: const Icon(Icons.update_rounded, size: 16),
            label: Text(tr('Xác nhận lại', 'Reconfirm')),
            style: FilledButton.styleFrom(
              minimumSize: const Size(44, 31),
              visualDensity: const VisualDensity(vertical: -1),
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 6),
              textStyle: AppTypography.labelMD,
              shape: RoundedRectangleBorder(borderRadius: AppRadius.cardSM),
            ),
          )
        else
          OutlinedButton.icon(
            onPressed: onView,
            icon: const Icon(HomeIcons.eye, size: 16),
            label: Text(tr('Xem chi tiết', 'View details')),
            style: _outlined(),
          ),
        if (onWithdraw != null)
          TextButton.icon(
            onPressed: onWithdraw,
            icon: const Icon(HomeIcons.x, size: 16),
            label: Text(tr('Hủy ứng tuyển', 'Withdraw')),
            style: _danger(),
          ),
      ],
    );
  }
}

/// An invitation to apply (T5).
class JobInvitationCard extends StatelessWidget {
  const JobInvitationCard({
    super.key,
    required this.invitation,
    required this.onView,
    this.onDecline,
  });

  final MyInvitation invitation;
  final VoidCallback onView;
  final VoidCallback? onDecline;

  @override
  Widget build(BuildContext context) {
    final i = invitation.invitation;
    final declined = i.status == 'declined';
    return _CardFrame(
      title: invitation.jobTitle,
      subtitle: invitation.jobStatus == JobStatus.open
          ? tr('Job đang mở', 'Open job')
          : tr('Job đã đóng', 'Closed job'),
      badge: statusBadge(
        invitationLabels[i.status] ?? i.status,
        declined ? HomeIcons.circleX : HomeIcons.bell,
        declined ? ProposalState.rejected.ink : AppColors.primary,
        declined
            ? ProposalState.rejected.tint
            : AppColors.primary.withValues(alpha: .08),
      ),
      since: tr(
        'Mời: ${elapsed(i.createdAt)}',
        'Invited: ${elapsed(i.createdAt)}',
      ),
      body: [
        if (i.message.isNotEmpty) ...[
          AppText.bodySM(i.message, color: AppColors.textPrimary),
          const SizedBox(height: 5),
        ],
      ],
      actions: [
        OutlinedButton.icon(
          onPressed: onView,
          icon: const Icon(HomeIcons.eye, size: 16),
          label: const Text('Xem job'),
          style: _outlined(),
        ),
        if (onDecline != null)
          TextButton.icon(
            onPressed: onDecline,
            icon: const Icon(HomeIcons.x, size: 16),
            label: Text(tr('Từ chối lời mời', 'Decline invitation')),
            style: _danger(),
          ),
      ],
    );
  }
}

class _JobMark extends StatelessWidget {
  const _JobMark();

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: AppRadius.cardSM,
      gradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          Color.alphaBlend(
            AppColors.surface.withValues(alpha: .20),
            AppColors.brandCobaltDeep,
          ),
          AppColors.brandCobaltDeep,
        ],
      ),
    ),
    child: const SizedBox.square(
      dimension: 38,
      child: Center(
        child: Icon(HomeIcons.briefcase, size: 23, color: AppColors.textOnDark),
      ),
    ),
  );
}

class _IconLabel extends StatelessWidget {
  const _IconLabel(this.icon, this.label, {this.color});

  final IconData icon;
  final String label;
  final Color? color; // null: AppColors.textPrimary, follows light/dark

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, color: (color ?? AppColors.textPrimary), size: 13),
      const SizedBox(width: 4),
      Flexible(
        child: AppText.labelSM(label, color: (color ?? AppColors.textPrimary)),
      ),
    ],
  );
}
