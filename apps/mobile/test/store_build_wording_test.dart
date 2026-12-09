import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

import 'english_core_test.dart' show openEnglish, screenText;
import 'support/prefs_fakes.dart';

/// Every screen without a path parameter, in the Play build, in both
/// languages: no escrow, NFT, on-chain or crypto wording (ADR-055, ADR-066).
/// Left out: the jobs screens and the skill picker, which show preview demo
/// data ("marketplace NFT" jobs, an "NFT" skill) standing in for user
/// content; english_jobs_test scans their code strings instead.
final _banned = RegExp(r'escrow|\bNFT\b|on-chain|crypto', caseSensitive: false);

const _routes = [
  RouteNames.onboarding,
  RouteNames.onboardingRole,
  RouteNames.onboardingSource,
  RouteNames.onboardingInterest,
  RouteNames.onboardingGoal,
  RouteNames.onboardingReview,
  RouteNames.login,
  RouteNames.loginMethods,
  RouteNames.loginEmail,
  RouteNames.home,
  RouteNames.more,
  RouteNames.wallet,
  RouteNames.walletHistory,
  RouteNames.walletEarnings,
  RouteNames.walletSpending,
  RouteNames.notifications,
  RouteNames.profile,
  RouteNames.settings,
  RouteNames.settingsBlocked,
  RouteNames.settingsDelete,
  RouteNames.profileEdit,
  RouteNames.profileTotp,
  RouteNames.profileKyc,
  RouteNames.profilePayout,
  RouteNames.profileReviews,
  RouteNames.portfolio,
  RouteNames.demoPublicProfile,
  RouteNames.marketplace,
  RouteNames.orders,
  RouteNames.nftOwnership,
  RouteNames.myAssets,
  RouteNames.exploreWork,
  RouteNames.exploreAssets,
  RouteNames.jobCreate,
  RouteNames.jobApplications,
  RouteNames.billing,
  RouteNames.jobPricing,
  RouteNames.licenses,
  RouteNames.licenseVerify,
  RouteNames.cases,
];

void main() {
  setUp(useMemoryPrefs);
  tearDown(() => AppPrefs.debugReset());

  for (final lang in AppLangChoice.values) {
    for (final location in _routes) {
      testWidgets('Play build (${lang.name}) wording on $location', (
        tester,
      ) async {
        await AppPrefs.setLang(lang);
        await openEnglish(tester, location, store: true);
        final text = screenText(tester);
        expect(
          _banned.allMatches(text).map((m) => m[0]),
          isEmpty,
          reason: text,
        );
      });
    }
  }
}
