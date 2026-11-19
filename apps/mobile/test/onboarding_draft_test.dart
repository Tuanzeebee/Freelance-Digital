import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/goal_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/interest_selection_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_draft.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/discovery_source_card.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/onboarding_role_card.dart';

// Copied from services/user-service/internal/entity/onboarding.go: the
// backend rejects any other value with 400.
const _personas = {'client', 'freelancer', 'creator', 'enterprise'};
const _sources = {
  'youtube', 'tiktok', 'facebook_x', 'google', 'friend_referral', //
  'tech_news', 'other',
};
const _domains = {
  'web3_blockchain',
  'fullstack_dev',
  'ui_ux_design',
  'ai_ml',
  'mobile_app',
  'templates_no_code',
  'audio_3d',
  'audio_music',
  'digital_marketing',
  'writing_translation',
  'education_coaching',
  'other',
};
const _goals = {
  'smart_escrow',
  'ai_matching',
  'nft_copyright',
  'instant_payout',
};

void main() {
  test('every choice maps to a value user-service accepts', () {
    expect(
      _personas,
      containsAll(OnboardingRole.values.map((v) => v.apiValue).toSet()),
    );
    expect(
      _sources,
      containsAll(DiscoverySource.values.map((v) => v.apiValue).toSet()),
    );
    expect(
      _domains,
      containsAll(OnboardingInterest.values.map((v) => v.apiValue).toSet()),
    );
    expect(OnboardingGoal.values.map((v) => v.apiValue).toSet(), _goals);
  });

  test('apiBody is the PUT /me/onboarding body', () {
    final draft = OnboardingDraft.fromQuery(const {
      'role': 'studio',
      'source': 'facebook',
      'interest': 'uiUx,web3',
      'goal': 'instantPayout',
    });
    addTearDown(draft.dispose);
    expect(draft.apiBody, {
      'persona': 'creator',
      'source': 'facebook_x',
      'domains': ['web3_blockchain', 'ui_ux_design'],
      'primary_goal': 'instant_payout',
    });
  });

  test('an old goal in a saved link leaves the goal to choose again', () {
    final draft = OnboardingDraft.fromQuery(const {'goal': 'trackPortfolio'});
    addTearDown(draft.dispose);
    expect(draft.goal, isNull);
  });

  test('a new draft chooses nothing for the user', () {
    final draft = OnboardingDraft.fromQuery(const {});
    addTearDown(draft.dispose);
    expect((draft.role, draft.source, draft.goal), (null, null, null));
    expect(draft.interests, isEmpty);
    expect(draft.query, isEmpty);
  });
}
