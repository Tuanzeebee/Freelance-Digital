import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/discovery_source_card.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_grid_card.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_role_card.dart';

/// Nothing is chosen for the user: picks the first option of the step shown.
Future<void> chooseFirst(WidgetTester tester) async {
  for (final type in [
    OnboardingRoleCard,
    DiscoverySourceCard,
    OnboardingGridCard,
  ]) {
    final option = find.byType(type);
    if (option.evaluate().isEmpty) continue;
    await tester.ensureVisible(option.first);
    await tester.pumpAndSettle();
    await tester.tap(option.first);
    await tester.pumpAndSettle();
    return;
  }
}
