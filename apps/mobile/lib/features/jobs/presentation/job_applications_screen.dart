import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_radius.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/config/theme/app_typography.dart';
import '../../../core/router/route_names.dart';
import '../../../core/utils/responsive.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../../shared/widgets/prova_logo.dart';
import '../../home/presentation/widgets/home_icons.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'widgets/job_application_card.dart';
import 'widgets/jobs_ui.dart';
import 'widgets/reconfirm_sheet.dart';
import '../../../core/config/app_prefs.dart';

/// My proposals by state (X9) and the invitations I received (T5).
class JobApplicationsScreen extends ConsumerStatefulWidget {
  const JobApplicationsScreen({super.key});

  @override
  ConsumerState<JobApplicationsScreen> createState() =>
      _JobApplicationsScreenState();
}

/// The "Lời mời" filter, after the proposal states.
const _invitations = 'invitations';

class _JobApplicationsScreenState extends ConsumerState<JobApplicationsScreen> {
  /// A [ProposalState], [_invitations], or null for all proposals.
  Object? _filter;
  bool _picked = false;

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  Future<void> _withdraw(MyProposal application) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(tr('Hủy ứng tuyển?', 'Withdraw application?')),
        content: Text(
          tr(
            'Đề xuất của bạn sẽ được rút khỏi job ${application.jobTitle}.',
            'Your proposal will be withdrawn from ${application.jobTitle}.',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(tr('Giữ ứng tuyển', 'Keep application')),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            style: TextButton.styleFrom(
              foregroundColor: ProposalState.rejected.ink,
            ),
            child: Text(tr('Xác nhận hủy', 'Withdraw')),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true) return;
    try {
      await ref.read(jobsRepositoryProvider).withdraw(application.proposal.id);
      ref.invalidate(myProposalsProvider);
      if (mounted) _say(tr('Đã rút đề xuất.', 'Proposal withdrawn.'));
    } catch (e) {
      if (mounted) _say(errorText(e));
    }
  }

  Future<void> _reconfirm(MyProposal application) async {
    final done = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (_) => ReconfirmSheet(application: application),
    );
    if (done == true && mounted) {
      ref.invalidate(myProposalsProvider);
      _say(tr('Đã xác nhận lại đề xuất.', 'Proposal reconfirmed.'));
    }
  }

  Future<void> _decline(MyInvitation invitation) async {
    try {
      await ref
          .read(jobsRepositoryProvider)
          .declineInvitation(invitation.invitation.id);
      ref.invalidate(myInvitationsProvider);
      if (mounted) _say(tr('Đã từ chối lời mời.', 'Invitation declined.'));
    } catch (e) {
      if (mounted) _say(errorText(e));
    }
  }

  void _open(String jobId) => context.push(RouteNames.jobDetailPath(jobId));

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: AppColors.statusBarStyle,
    child: Scaffold(
      backgroundColor: AppColors.surfaceSecondary,
      body: Container(
        constraints: const BoxConstraints.expand(),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              AppColors.surface,
              Color.alphaBlend(
                AppColors.primary.withValues(alpha: .045),
                AppColors.surface,
              ),
            ],
          ),
        ),
        child: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(2, 2, 2, AppSpacing.lg),
            child: ResponsiveCenter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      IconButton(
                        tooltip: tr('Quay lại', 'Back'),
                        icon: Icon(
                          Icons.arrow_back_rounded,
                          color: JobsStyle.ink,
                        ),
                        onPressed: () => context.canPop()
                            ? context.pop()
                            : context.go(RouteNames.jobs),
                      ),
                      ProvaWordmark(
                        markSize: 27,
                        textStyle: AppTypography.headingLG,
                        vaColor: AppColors.textPrimary,
                      ),
                    ],
                  ),
                  const SizedBox(height: 7),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          header: true,
                          child: AppText.headingLG(
                            tr('Job đang ứng tuyển', 'Jobs I applied to'),
                            weight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 4),
                        AppText.bodySM(
                          tr(
                            'Quản lý các job bạn đã ứng tuyển và theo dõi trạng thái.',
                            'Manage the jobs you applied to and follow their status.',
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  AsyncView(
                    value: ref.watch(myProposalsProvider),
                    onRetry: () => ref.invalidate(myProposalsProvider),
                    data: (entries) {
                      final invites =
                          ref.watch(myInvitationsProvider).value ??
                          const <MyInvitation>[];
                      final counts = {
                        for (final state in ProposalState.values)
                          state: entries
                              .where((entry) => entry.state == state)
                              .length,
                      };
                      // A proposal on hold for reconfirmation opens first.
                      final filter =
                          _picked || counts[ProposalState.reconfirm] == 0
                          ? _filter
                          : ProposalState.reconfirm;
                      final matches = entries.where(
                        (entry) => filter == null || entry.state == filter,
                      );
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _Overview(counts: counts),
                          const SizedBox(height: 3),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                _Filter(
                                  label: tr(
                                    'Tất cả (${entries.length})',
                                    'All (${entries.length})',
                                  ),
                                  selected: filter == null,
                                  onTap: () => _pick(null),
                                ),
                                for (final state in ProposalState.values) ...[
                                  const SizedBox(width: 5),
                                  _Filter(
                                    label: '${state.label} (${counts[state]})',
                                    icon: state.icon,
                                    selected: filter == state,
                                    onTap: () => _pick(state),
                                  ),
                                ],
                                const SizedBox(width: 5),
                                _Filter(
                                  label: tr(
                                    'Lời mời (${invites.length})',
                                    'Invitations (${invites.length})',
                                  ),
                                  icon: HomeIcons.bell,
                                  selected: filter == _invitations,
                                  onTap: () => _pick(_invitations),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 4),
                          if (filter == _invitations) ...[
                            if (invites.isEmpty)
                              _empty(
                                tr(
                                  'Chưa có lời mời nào.',
                                  'No invitations yet.',
                                ),
                              ),
                            for (final i in invites)
                              Padding(
                                padding: const EdgeInsets.only(
                                  bottom: AppSpacing.sm,
                                ),
                                child: JobInvitationCard(
                                  key: ValueKey(i.invitation.id),
                                  invitation: i,
                                  onView: () => _open(i.invitation.jobId),
                                  onDecline:
                                      i.jobStatus == JobStatus.open &&
                                          const {
                                            'invited',
                                            'viewed',
                                          }.contains(i.invitation.status)
                                      ? () => _decline(i)
                                      : null,
                                ),
                              ),
                          ] else ...[
                            if (matches.isEmpty)
                              _empty(
                                filter == null
                                    ? tr(
                                        'Bạn chưa ứng tuyển job nào.',
                                        'You have not applied to any jobs yet.',
                                      )
                                    : tr(
                                        'Chưa có job ở trạng thái này.',
                                        'No jobs in this status.',
                                      ),
                              ),
                            for (final entry in matches)
                              Padding(
                                padding: const EdgeInsets.only(
                                  bottom: AppSpacing.sm,
                                ),
                                child: JobApplicationCard(
                                  key: ValueKey(entry.proposal.id),
                                  application: entry,
                                  onView: () => _open(entry.proposal.jobId),
                                  onReconfirm:
                                      entry.state == ProposalState.reconfirm
                                      ? () => _reconfirm(entry)
                                      : null,
                                  onWithdraw: entry.state.canWithdraw
                                      ? () => _withdraw(entry)
                                      : null,
                                ),
                              ),
                          ],
                        ],
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );

  void _pick(Object? filter) => setState(() {
    _picked = true;
    _filter = filter;
  });

  Widget _empty(String text) => Padding(
    padding: const EdgeInsets.all(AppSpacing.xl),
    child: AppText.body(
      text,
      align: TextAlign.center,
      color: AppColors.textSecondary,
    ),
  );
}

class _Overview extends StatelessWidget {
  const _Overview({required this.counts});

  final Map<ProposalState, int> counts;

  @override
  Widget build(BuildContext context) {
    final metrics = [
      (
        tr('Đang chờ', 'Pending'),
        counts[ProposalState.sent]! + counts[ProposalState.reconfirm]!,
        AppColors.primary,
      ),
      (
        tr('Cần xác nhận', 'To confirm'),
        counts[ProposalState.reconfirm]!,
        ProposalState.reconfirm.ink,
      ),
      (
        tr('Có hợp đồng', 'Contracted'),
        counts[ProposalState.contract]!,
        ProposalState.contract.ink,
      ),
      (
        tr('Đã từ chối', 'Declined'),
        counts[ProposalState.rejected]!,
        ProposalState.rejected.ink,
      ),
    ];
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: AppRadius.cardSM,
        border: Border.all(color: AppColors.primary.withValues(alpha: .14)),
        gradient: LinearGradient(
          colors: [
            AppColors.surface.withValues(alpha: .58),
            AppColors.secondary.withValues(alpha: .18),
          ],
        ),
      ),
      child: Stack(
        children: [
          PositionedDirectional(
            top: 3,
            end: 7,
            child: ExcludeSemantics(
              child: Transform.rotate(
                angle: -.22,
                child: Icon(
                  HomeIcons.folderOpen,
                  size: 62,
                  color: AppColors.primary.withValues(alpha: .065),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(9),
            child: Row(
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: .09),
                    borderRadius: AppRadius.cardSM,
                  ),
                  child: const SizedBox.square(
                    dimension: 38,
                    child: Center(
                      child: Icon(
                        HomeIcons.briefcase,
                        size: 19,
                        color: AppColors.primary,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppText.label(
                        tr('Tổng quan ứng tuyển', 'Application overview'),
                        color: AppColors.textPrimary,
                      ),
                      const SizedBox(height: 4),
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final compact =
                              constraints.maxWidth < 252 ||
                              MediaQuery.textScalerOf(context).scale(1) > 1.25;
                          final width =
                              constraints.maxWidth / (compact ? 2 : 4);
                          return Wrap(
                            runSpacing: 8,
                            children: [
                              for (final (index, (label, value, color))
                                  in metrics.indexed)
                                SizedBox(
                                  width: width,
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      border: index % (compact ? 2 : 4) == 0
                                          ? null
                                          : BorderDirectional(
                                              start: BorderSide(
                                                color: AppColors.primary
                                                    .withValues(alpha: .16),
                                              ),
                                            ),
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsetsDirectional.only(
                                        start: 4,
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          AppText.headingMD(
                                            '$value',
                                            color: color,
                                            weight: FontWeight.w800,
                                          ),
                                          AppText.labelSM(label),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Filter extends StatelessWidget {
  const _Filter({
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: selected,
    child: TextButton(
      onPressed: onTap,
      style: TextButton.styleFrom(
        backgroundColor: selected
            ? AppColors.primary
            : AppColors.primary.withValues(alpha: .065),
        foregroundColor: selected
            ? AppColors.textOnDark
            : AppColors.textPrimary,
        minimumSize: const Size(44, 27),
        padding: const EdgeInsets.symmetric(horizontal: 6),
        textStyle: AppTypography.labelSM.copyWith(
          fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
          letterSpacing: 0,
        ),
        shape: const StadiumBorder(),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 12), const SizedBox(width: 3)],
          Text(label),
        ],
      ),
    ),
  );
}
