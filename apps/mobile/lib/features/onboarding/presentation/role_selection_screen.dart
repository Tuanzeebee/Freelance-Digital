import 'package:flutter/material.dart';

import '../../../shared/widgets/store_purchase_notice.dart';
import 'widgets/onboarding_role_card.dart';
import 'widgets/onboarding_scaffold.dart';

export 'widgets/onboarding_role_card.dart' show OnboardingRole;

/// Step one owns only a local choice, never an authenticated account role.
class RoleSelectionScreen extends StatefulWidget {
  const RoleSelectionScreen({
    super.key,
    required this.onContinue,
    this.initialRole,
  });

  final ValueChanged<OnboardingRole> onContinue;
  final OnboardingRole? initialRole;

  @override
  State<RoleSelectionScreen> createState() => _RoleSelectionScreenState();
}

class _RoleSelectionScreenState extends State<RoleSelectionScreen> {
  late OnboardingRole? _role = widget.initialRole;

  @override
  void didUpdateWidget(covariant RoleSelectionScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialRole != oldWidget.initialRole) {
      _role = widget.initialRole;
    }
  }

  @override
  Widget build(BuildContext context) => OnboardingScaffold(
    step: 1,
    title: 'Bạn tham gia Prova với vai trò nào?',
    description: storeBuildOf(context)
        ? 'Chọn vai trò để Prova thiết lập bảng điều khiển phù hợp.'
        : 'Chọn vai trò để thiết lập quy trình ký quỹ Smart Escrow và bảng điều khiển phù hợp.',
    onContinue: _role == null
        ? null
        // Read at tap time: a tap right after choosing sends that choice.
        : () => widget.onContinue(_role!),
    content: (context, scale) => Column(
      children: [
        for (final role in OnboardingRole.values)
          Padding(
            padding: EdgeInsets.only(bottom: 12 * scale),
            child: OnboardingRoleCard(
              role: role,
              selected: role == _role,
              scale: scale,
              onTap: () => setState(() => _role = role),
            ),
          ),
      ],
    ),
  );
}
