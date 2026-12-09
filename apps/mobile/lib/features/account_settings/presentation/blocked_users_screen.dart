import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/theme/app_colors.dart';
import '../../../core/config/theme/app_spacing.dart';
import '../../../core/router/route_names.dart';
import '../../../shared/widgets/app_text.dart';
import '../../../shared/widgets/async_view.dart';
import '../../inbox/data/inbox_preview.dart';
import '../../inbox/data/safety_repository.dart';
import '../../inbox/presentation/widgets/safety_sheets.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../../../core/config/app_prefs.dart';

/// People the signed-in user has blocked.
class BlockedUsersScreen extends ConsumerWidget {
  const BlockedUsersScreen({super.key, required this.inbox});

  final InboxPreview inbox;

  @override
  Widget build(BuildContext context, WidgetRef ref) => JobWorkspaceFrame(
    title: tr('Người đã chặn', 'Blocked people'),
    subtitle: tr(
      'Hai bên không thể nhắn tin hoặc gọi cho nhau',
      'Neither side can message or call the other',
    ),
    backFallback: RouteNames.settings,
    children: [
      AsyncView(
        value: ref.watch(blockedUsersProvider),
        onRetry: () => ref.invalidate(blockedUsersProvider),
        data: (people) => people.isEmpty
            ? JobPanel(
                child: AppText.body(
                  tr('Bạn chưa chặn ai.', 'You have not blocked anyone.'),
                ),
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final person in people)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                      child: JobPanel(
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  AppText.label(person.name, maxLines: 2),
                                  if (person.username.isNotEmpty)
                                    AppText.bodySM(
                                      '@${person.username}',
                                      color: AppColors.textSecondary,
                                      maxLines: 1,
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            TextButton(
                              style: TextButton.styleFrom(
                                minimumSize: const Size(44, 44),
                              ),
                              onPressed: () => unblockUser(
                                context,
                                inbox,
                                accountId: person.id,
                                name: person.name,
                              ),
                              child: Text(tr('Bỏ chặn', 'Unblock')),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
      ),
    ],
  );
}
