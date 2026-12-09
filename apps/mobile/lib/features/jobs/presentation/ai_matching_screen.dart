import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../profile/presentation/widgets/profile_ui.dart';
import '../data/job_models.dart';
import '../providers/jobs_providers.dart';
import 'manage_jobs_screen.dart' show cardName;
import 'widgets/jobs_ui.dart';
import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/app_prefs.dart';

/// AI matching for one of my jobs and invitations to apply (T6). Without a
/// job it uses my first open job, with a picker to switch.
class AiMatchingScreen extends ConsumerStatefulWidget {
  const AiMatchingScreen({super.key, this.jobId});
  final String? jobId;

  @override
  ConsumerState<AiMatchingScreen> createState() => _AiMatchingScreenState();
}

class _AiMatchingScreenState extends ConsumerState<AiMatchingScreen> {
  int _tab = 0;
  String? _picked;
  bool _busy = false;

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final mine = widget.jobId == null
        ? ref.watch(myJobsProvider(JobStatus.open))
        : null;
    final openJobs = mine?.value?.items ?? const <JobView>[];
    final jobId = widget.jobId ?? _picked ?? openJobs.firstOrNull?.job.id;
    return JobsPage(
      title: 'AI Matching Engine',
      subtitle: tr(
        'Sử dụng AI để tìm kiếm freelancer phù hợp nhất với yêu cầu dự án của bạn',
        'Use AI to find the freelancers who best fit your project',
      ),
      headingArt: ReferenceArtwork(
        region: const Rect.fromLTWH(729, 70, 99, 156),
        width: 99 * s,
        height: 156 * s,
      ),
      children: [
        SizedBox(height: 20 * s),
        if (mine != null && jobId == null)
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 10 * s),
            child: AsyncView(
              value: mine,
              onRetry: () => ref.invalidate(myJobsProvider(JobStatus.open)),
              data: (_) => JobPanel(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      tr(
                        'Đăng job để AI gợi ý freelancer phù hợp.',
                        'Post a job so AI can suggest matching freelancers.',
                      ),
                      style: JobsStyle.text(13),
                    ),
                    SizedBox(height: 10 * s),
                    JobAction(
                      label: tr('Đăng job mới', 'Post a new job'),
                      icon: Icons.add_rounded,
                      onPressed: () => context.push(RouteNames.jobCreate),
                    ),
                  ],
                ),
              ),
            ),
          )
        else if (jobId != null)
          ..._matching(jobId, openJobs),
        SizedBox(height: 4 * s),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 18 * s),
          child: JobAction(
            label: tr('Khám phá danh sách Job', 'Browse jobs'),
            outlined: true,
            onPressed: () => context.go(RouteNames.jobs),
          ),
        ),
      ],
    );
  }

  List<Widget> _matching(String jobId, List<JobView> openJobs) {
    final s = JobsStyle.scale(context);
    final view = ref.watch(jobViewProvider(jobId));
    final matches = ref.watch(jobMatchesProvider(jobId));
    final invitations =
        ref.watch(jobInvitationsProvider(jobId)).value ?? const <Invitation>[];
    final invited = {for (final i in invitations) i.freelancerId};
    final found = matches.value ?? const <MatchedFreelancer>[];
    final ids = {for (final m in found) m.id, ...invited}.toList()..sort();
    final cards =
        ref.watch(profileCardsProvider(ids.join(','))).value ??
        const <String, ProfileCard>{};
    return [
      if (openJobs.length > 1) ...[
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 10 * s),
          child: DropdownButtonFormField<String>(
            key: const Key('matching-job'),
            initialValue: jobId,
            isExpanded: true,
            decoration: JobsStyle.input(context),
            items: [
              for (final v in openJobs)
                DropdownMenuItem(
                  value: v.job.id,
                  child: Text(v.job.title, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (id) => setState(() {
              _picked = id;
              _tab = 0;
            }),
          ),
        ),
        SizedBox(height: 8 * s),
      ],
      Padding(
        padding: EdgeInsets.symmetric(horizontal: 10 * s),
        child: AsyncView(
          value: view,
          onRetry: () => ref.invalidate(jobViewProvider(jobId)),
          data: (v) => JobPanel(
            padding: 15,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                JobSummary(
                  job: v.job,
                  company: false,
                  trailing: SizedBox(
                    width: 71 * s,
                    child: JobAction(
                      compact: true,
                      label: 'Xem job',
                      outlined: true,
                      onPressed: () =>
                          context.push(RouteNames.jobStatusPath(jobId)),
                    ),
                  ),
                ),
                SizedBox(height: 10 * s),
                JobTags(labels: v.job.skills.take(4).toList()),
              ],
            ),
          ),
        ),
      ),
      Padding(
        padding: EdgeInsets.symmetric(horizontal: 18 * s),
        child: Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => context.push(RouteNames.jobManage),
            icon: const Icon(Icons.assignment_outlined, size: 17),
            label: Text(tr('Quản lý Job đã đăng', 'Manage posted jobs')),
          ),
        ),
      ),
      SizedBox(height: 12 * s),
      Row(
        children: [
          for (final (index, label) in [
            (0, tr('Đề xuất (${found.length})', 'Suggested (${found.length})')),
            (
              1,
              tr(
                'Đã mời (${invitations.length})',
                'Invited (${invitations.length})',
              ),
            ),
          ])
            Expanded(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  border: Border(
                    bottom: BorderSide(
                      color: _tab == index ? JobsStyle.blue : JobsStyle.line,
                      width: _tab == index ? 2 : 1,
                    ),
                  ),
                ),
                child: TextButton(
                  onPressed: () => setState(() => _tab = index),
                  style: TextButton.styleFrom(
                    foregroundColor: _tab == index
                        ? JobsStyle.blue
                        : JobsStyle.muted,
                    padding: EdgeInsets.symmetric(vertical: 13 * s),
                    textStyle: JobsStyle.text(12.5, weight: FontWeight.w600),
                  ),
                  child: Text(label),
                ),
              ),
            ),
        ],
      ),
      SizedBox(height: 12 * s),
      if (_tab == 0)
        AsyncView(
          value: matches,
          onRetry: () => ref.invalidate(jobMatchesProvider(jobId)),
          data: (list) => Column(
            children: [
              if (list.isEmpty)
                _empty(
                  tr(
                    'Chưa tìm thấy freelancer phù hợp. Thử thêm kỹ năng hoặc mô tả rõ hơn.',
                    'No matching freelancers yet. Try adding skills or a clearer description.',
                  ),
                ),
              for (final (rank, m) in list.indexed)
                Padding(
                  padding: EdgeInsets.fromLTRB(10 * s, 0, 10 * s, 9 * s),
                  child: _MatchCard(
                    rank: rank,
                    match: m,
                    card: cards[m.id],
                    invited: invited.contains(m.id),
                    onInvite: _busy
                        ? null
                        : () => _invite(jobId, m.id, _name(m, cards[m.id])),
                  ),
                ),
            ],
          ),
        )
      else ...[
        if (invitations.isEmpty)
          _empty(
            tr(
              'Bạn chưa mời freelancer nào.',
              'You have not invited any freelancers yet.',
            ),
          ),
        for (final i in invitations)
          Padding(
            padding: EdgeInsets.fromLTRB(10 * s, 0, 10 * s, 9 * s),
            child: JobPanel(
              child: Row(
                children: [
                  ProfileAvatar(
                    image: cards[i.freelancerId]?.avatarUrl,
                    name: cardName(cards[i.freelancerId], i.freelancerId),
                    size: 40,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      cardName(cards[i.freelancerId], i.freelancerId),
                      style: JobsStyle.text(13, weight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    invitationLabels[i.status] ?? i.status,
                    style: JobsStyle.text(11.5, color: JobsStyle.muted),
                  ),
                ],
              ),
            ),
          ),
      ],
    ];
  }

  static String _name(MatchedFreelancer m, ProfileCard? card) =>
      m.displayName.isNotEmpty
      ? m.displayName
      : card?.displayName ?? (m.username.isEmpty ? 'Freelancer' : m.username);

  Widget _empty(String text) => Padding(
    padding: const EdgeInsets.all(24),
    child: Text(
      text,
      textAlign: TextAlign.center,
      style: JobsStyle.text(13, color: JobsStyle.muted),
    ),
  );

  Future<void> _invite(String jobId, String freelancerId, String name) async {
    final message = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _InviteSheet(name: name),
    );
    if (message == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final r = await ref.read(jobsRepositoryProvider).invite(jobId, [
        freelancerId,
      ], message);
      ref.invalidate(jobInvitationsProvider(jobId));
      if (!mounted) return;
      if (r.skipped.isNotEmpty) {
        final reason =
            skipReasons[r.skipped.first.reason] ??
            tr('đã được mời', 'already invited');
        _say(
          tr(
            'Không mời được $name: $reason.',
            'Could not invite $name: $reason.',
          ),
        );
      } else {
        _say(tr('Đã mời $name.', 'Invited $name.'));
      }
    } catch (e) {
      if (mounted) _say(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }
}

/// An optional note (≤ 500, no contact details: the server refuses them).
class _InviteSheet extends StatefulWidget {
  const _InviteSheet({required this.name});
  final String name;

  @override
  State<_InviteSheet> createState() => _InviteSheetState();
}

class _InviteSheetState extends State<_InviteSheet> {
  final _message = TextEditingController();

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SafeArea(
    child: SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        20,
        0,
        20,
        16 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr(
              'Mời ${widget.name} ứng tuyển',
              'Invite ${widget.name} to apply',
            ),
            style: JobsStyle.text(16, weight: FontWeight.w700),
          ),
          const SizedBox(height: 10),
          TextField(
            key: const Key('invite-message'),
            controller: _message,
            maxLines: 3,
            maxLength: JobLimits.maxInviteMessage,
            decoration: JobsStyle.input(
              context,
              hint: tr(
                'Lời nhắn (tùy chọn, không kèm số điện thoại, email, link)',
                'Message (optional, no phone numbers, emails or links)',
              ),
            ),
          ),
          const SizedBox(height: 8),
          FilledButton.icon(
            onPressed: () => Navigator.pop(context, _message.text.trim()),
            icon: const Icon(Icons.send_outlined, size: 18),
            label: Text(tr('Gửi lời mời', 'Send invite')),
          ),
        ],
      ),
    ),
  );
}

class _MatchCard extends StatelessWidget {
  const _MatchCard({
    required this.rank,
    required this.match,
    required this.card,
    required this.invited,
    required this.onInvite,
  });
  final int rank;
  final MatchedFreelancer match;
  final ProfileCard? card;
  final bool invited;
  final VoidCallback? onInvite;

  @override
  Widget build(BuildContext context) {
    final s = JobsStyle.scale(context);
    final top = rank == 0;
    final name = _AiMatchingScreenState._name(match, card);
    final percent = (match.score * 100).round().clamp(0, 100);
    final ring =
        62 * s * math.max(1, MediaQuery.textScalerOf(context).scale(1));
    final ratingCount = card?.ratingCount ?? 0;
    return JobPanel(
      highlighted: top,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 72 * s,
                height: 73 * s,
                child: Stack(
                  children: [
                    Positioned(
                      left: 4 * s,
                      top: 2 * s,
                      child: ProfileAvatar(
                        image: match.avatarUrl ?? card?.avatarUrl,
                        name: name,
                        size: 66 * s,
                      ),
                    ),
                    Positioned(
                      left: -2 * s,
                      top: -6 * s,
                      child: Container(
                        width: 25 * s,
                        height: 25 * s,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: top
                              ? JobsStyle.blue
                              : AppColors.tone(
                                  const Color(0xFFEAF0FA),
                                  const Color(0xFF10204A),
                                ),
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: AppColors.surface,
                            width: 2,
                          ),
                        ),
                        child: Text(
                          '${rank + 1}',
                          style: JobsStyle.text(
                            13,
                            weight: FontWeight.w700,
                            color: top ? Colors.white : JobsStyle.ink,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(width: 9 * s),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            name,
                            style: JobsStyle.text(
                              13.5,
                              weight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (card?.kycVerified ?? false) ...[
                          const SizedBox(width: 4),
                          Icon(
                            Icons.verified_rounded,
                            color: const Color(0xFF0BB56A),
                            size: 14 * s,
                          ),
                        ],
                      ],
                    ),
                    SizedBox(height: 3 * s),
                    if (match.title.isNotEmpty)
                      Text(
                        match.title,
                        style: JobsStyle.text(11.5, color: JobsStyle.muted),
                      ),
                    if (top)
                      Container(
                        margin: EdgeInsets.only(top: 4 * s),
                        padding: EdgeInsets.symmetric(
                          horizontal: 9 * s,
                          vertical: 4 * s,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFFC9F5E2),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'Top match',
                          style: JobsStyle.text(
                            10.5,
                            color: const Color(0xFF087E48),
                            weight: FontWeight.w600,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              SizedBox(width: 5 * s),
              SizedBox(
                width: ring,
                height: ring,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox.expand(
                      child: CircularProgressIndicator(
                        value: percent / 100,
                        strokeWidth: 4 * s,
                        backgroundColor: AppColors.tone(
                          const Color(0xFFE0EBFC),
                          const Color(0xFF10204A),
                        ),
                        color: top ? const Color(0xFF00AFF2) : JobsStyle.blue,
                      ),
                    ),
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '$percent%',
                          style: JobsStyle.text(
                            16,
                            color: JobsStyle.blue,
                            weight: FontWeight.w800,
                          ),
                        ),
                        Text(
                          tr('Phù hợp', 'Match'),
                          style: JobsStyle.text(8.5, color: JobsStyle.muted),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (ratingCount > 0)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.star_rounded,
                  color: const Color(0xFFFFAF00),
                  size: 18 * s,
                ),
                SizedBox(width: 4 * s),
                Flexible(
                  child: Text(
                    tr(
                      '${card!.ratingAvg.toStringAsFixed(1)} ($ratingCount đánh giá)',
                      '${card!.ratingAvg.toStringAsFixed(1)} ($ratingCount reviews)',
                    ),
                    style: JobsStyle.text(12, color: JobsStyle.muted),
                  ),
                ),
              ],
            ),
          SizedBox(height: 6 * s),
          JobTags(labels: match.skills.take(6).toList()),
          SizedBox(height: 9 * s),
          Row(
            children: [
              Expanded(
                flex: 5,
                child: JobAction(
                  label: 'Xem profile',
                  outlined: true,
                  onPressed: match.username.isEmpty
                      ? null
                      : () => context.push(
                          RouteNames.publicProfileOf(match.username),
                        ),
                ),
              ),
              SizedBox(width: 8 * s),
              Expanded(
                flex: 6,
                child: JobAction(
                  label: invited
                      ? tr('Đã mời', 'Invited')
                      : tr('Mời ứng tuyển', 'Invite to apply'),
                  icon: Icons.send_outlined,
                  onPressed: invited ? null : onInvite,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
