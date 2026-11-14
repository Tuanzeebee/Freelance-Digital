import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/route_names.dart';
import '../../../shared/widgets/async_view.dart';
import '../../jobs/presentation/widgets/job_workspace_ui.dart';
import '../../jobs/presentation/widgets/jobs_ui.dart';
import '../data/contract_models.dart';
import '../providers/contracts_providers.dart';

/// My contracts as client or freelancer (T7). A freelancer never sees a
/// client's draft.
class ContractsScreen extends ConsumerStatefulWidget {
  const ContractsScreen({super.key});

  @override
  ConsumerState<ContractsScreen> createState() => _ContractsScreenState();
}

class _ContractsScreenState extends ConsumerState<ContractsScreen> {
  PartyRole _role = PartyRole.client;

  @override
  Widget build(BuildContext context) {
    final items = ref.watch(myContractsProvider(_role));
    return JobWorkspaceFrame(
      title: 'Hợp đồng',
      subtitle: 'Hợp đồng của các job bạn thuê hoặc nhận làm',
      children: [
        WorkspaceTabs(
          labels: const ['Tôi là client', 'Tôi là freelancer'],
          selected: _role.index,
          onSelected: (i) => setState(() => _role = PartyRole.values[i]),
        ),
        const SizedBox(height: 10),
        AsyncView(
          value: items,
          onRetry: () => ref.invalidate(myContractsProvider(_role)),
          data: (list) => list.isEmpty
              ? JobPanel(
                  child: Text(
                    _role == PartyRole.client
                        ? 'Chưa có hợp đồng. Tạo hợp đồng từ proposal ở mục Quản lý job.'
                        : 'Chưa có hợp đồng nào gửi cho bạn.',
                    style: workspaceText(12),
                  ),
                )
              : Column(
                  children: [
                    for (final item in list)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: ContractCard(
                          item: item,
                          onTap: () => context.push(
                            RouteNames.contractPath(item.contract.id),
                          ),
                        ),
                      ),
                  ],
                ),
        ),
      ],
    );
  }
}

class ContractCard extends StatelessWidget {
  const ContractCard({super.key, required this.item, this.onTap});
  final ContractListItem item;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = item.contract;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(15),
        onTap: onTap,
        child: JobPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      item.jobTitle.isEmpty ? 'Hợp đồng' : item.jobTitle,
                      style: workspaceText(13, strong: true),
                    ),
                  ),
                  const SizedBox(width: 6),
                  ContractStatusBadge(c.status),
                ],
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 10,
                runSpacing: 4,
                children: [
                  WorkspaceMeta(
                    Icons.history_rounded,
                    'Phiên bản ${c.version}',
                  ),
                  if (item.boardPercent case final p?)
                    WorkspaceMeta(Icons.view_kanban_outlined, 'Bảng task $p%'),
                  if (item.progressLevel >= 2)
                    const WorkspaceBadge('Quá hạn', neutral: true),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class ContractStatusBadge extends StatelessWidget {
  const ContractStatusBadge(this.status, {super.key});
  final ContractStatus status;

  @override
  Widget build(BuildContext context) => WorkspaceBadge(
    status.label,
    neutral: switch (status) {
      ContractStatus.declined ||
      ContractStatus.cancelled ||
      ContractStatus.terminated => true,
      _ => false,
    },
  );
}
