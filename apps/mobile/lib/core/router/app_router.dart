import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/orders/presentation/my_licenses_screen.dart';
import '../../features/marketplace/presentation/widgets/asset_preview_pages.dart';
import '../../features/marketplace/presentation/report_asset_screen.dart';
import '../config/app_config.dart';
import '../network/api_client.dart';
import '../providers/core_providers.dart';
import '../../features/account_settings/data/account_settings_preview.dart';
import '../../features/account_settings/presentation/blocked_users_screen.dart';
import '../../features/billing/presentation/billing_screen.dart';
import '../../features/auth/presentation/accept_terms_screen.dart';
import '../../features/account_settings/presentation/delete_account_screen.dart';
import '../../features/account_settings/presentation/kyc_settings_screen.dart';
import '../../features/account_settings/presentation/payout_account_screen.dart';
import '../../features/account_settings/presentation/linked_wallets_screen.dart';
import '../../features/account_settings/presentation/prova_settings.dart';
import '../../features/account_settings/presentation/rating_review_screen.dart';
import '../../features/account_settings/presentation/skill_tags_screen.dart';
import '../../features/account_settings/presentation/totp_settings_screen.dart';
import '../../features/auth/data/auth_controller.dart';
import '../../features/auth/presentation/login_entry_screen.dart';
import '../../features/auth/presentation/widgets/complete_sign_in.dart';
import '../../features/auth/providers/me_provider.dart';
import '../../features/auth/presentation/email_login_screen.dart';
import '../../features/auth/presentation/wallet_login_screen.dart';
import '../../features/auth/presentation/social_login_screen.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/cases/presentation/cases_screens.dart';
import '../../features/contracts/presentation/contract_board_screen.dart';
import '../../features/contracts/presentation/contract_detail_screen.dart';
import '../../features/contracts/presentation/contract_terms_screen.dart';
import '../../features/contracts/presentation/contracts_screen.dart';
import '../../features/explore/presentation/explore_screen.dart';
import '../../features/explore/presentation/explore_hub_screen.dart';
import '../../features/home/presentation/main_shell.dart';
import '../../features/inbox/data/inbox_preview.dart';
import '../../features/inbox/presentation/conversation_screen.dart';
import '../../features/inbox/presentation/inbox_screen.dart';
import '../../features/inbox/presentation/notifications_screen.dart';
import '../../features/jobs/data/job_models.dart' show JobBudget;
import '../../features/jobs/presentation/ai_matching_screen.dart';
import '../../features/jobs/presentation/create_job_screen.dart';
import '../../features/jobs/presentation/job_application_screen.dart';
import '../../features/jobs/presentation/job_applications_screen.dart';
import '../../features/jobs/presentation/job_list_screen.dart';
import '../../features/jobs/presentation/job_pricing_screen.dart';
import '../../features/jobs/presentation/job_recommendations_screen.dart';
import '../../features/jobs/presentation/job_status_screen.dart';
import '../../features/jobs/presentation/manage_jobs_screen.dart';
import '../../features/marketplace/data/marketplace_preview.dart';
import '../../features/marketplace/presentation/asset_loader.dart';
import '../../features/marketplace/presentation/marketplace_screen.dart';
import '../../features/more/presentation/more_screen.dart';
import '../../features/marketplace/presentation/edit_asset_screen.dart';
import '../../features/marketplace/presentation/edit_licenses_screen.dart';
import '../../features/marketplace/presentation/my_assets_screen.dart';
import '../../features/nft/presentation/nft_ownership_screen.dart';
import '../../features/orders/presentation/checkout_screen.dart';
import '../../features/orders/presentation/my_orders_screen.dart';
import '../../features/orders/presentation/order_detail_screen.dart';
import '../../features/onboarding/presentation/onboarding_screen.dart';
import '../../features/profile/presentation/edit_profile_screen.dart';
import '../../features/profile/presentation/onchain_portfolio_screen.dart';
import '../../features/profile/presentation/profile_screen.dart';
import '../../features/profile/presentation/public_profile_screen.dart';
import '../../features/onboarding/presentation/role_selection_screen.dart';
import '../../features/onboarding/presentation/discovery_source_screen.dart';
import '../../features/onboarding/presentation/interest_selection_screen.dart';
import '../../features/onboarding/presentation/goal_selection_screen.dart';
import '../../features/onboarding/presentation/onboarding_draft.dart';
import '../../features/onboarding/presentation/onboarding_review_screen.dart';
import '../../features/project/presentation/project_detail_screen.dart';
import '../../features/wallet/data/wallet_preview.dart';
import '../../features/wallet/presentation/wallet_balance_screen.dart';
import '../../features/wallet/presentation/wallet_dashboard_screen.dart';
import '../../features/wallet/presentation/wallet_history_screen.dart';
import 'route_names.dart';

/// Top-level `GoRouter` for the Prova mobile app.
///
/// The tab roots and wallet detail routes share a `StatefulShellRoute`.
final GoRouter appRouter = createAppRouter(
  storeBuild: AppConfig.storeBuildDefine,
);

GoRouter createAppRouter({
  String initialLocation = RouteNames.onboarding,
  AuthController? auth,
  bool storeBuild = false,
}) {
  final session = auth ?? mobileAuth;
  late final GoRouter router;
  router = GoRouter(
    initialLocation: initialLocation,
    refreshListenable: _AuthRefresh(
      session,
      () => router.routerDelegate.currentConfiguration.uri.path,
    ),
    redirect: (_, state) => authRedirect(session, state.uri),
    routes: _routes(
      session.api.configured
          ? ApiInbox(ApiClient(origin: session.api.baseUrl, tokens: session))
          : InboxPreview(),
      AccountSettingsPreview(),
      session,
      storeBuild: storeBuild,
    ),
  );
  return router;
}

/// With a backend, only onboarding and sign-in are open without a session,
/// a signed-in user skips the login screens, and nothing opens until the
/// current terms are accepted. The demo (no backend) is never gated.
String? authRedirect(AuthController auth, Uri uri) {
  if (!auth.api.configured) return null;
  final path = uri.path;
  final open =
      path == RouteNames.onboarding ||
      path.startsWith('/onboarding/') ||
      path == RouteNames.login ||
      path.startsWith('${RouteNames.login}/');
  final signedIn = auth.session != null;
  if (!signedIn && !open) return RouteNames.login;
  if (signedIn && path.startsWith(RouteNames.login)) return RouteNames.home;
  if (!signedIn) return null;
  final atTerms = path == RouteNames.termsAccept;
  if (auth.termsRequired && !atTerms) {
    return Uri(
      path: RouteNames.termsAccept,
      queryParameters: {'from': uri.toString()},
    ).toString();
  }
  if (!auth.termsRequired && atTerms) {
    final from = uri.queryParameters['from'] ?? '';
    final inside =
        from.startsWith('/') &&
        !from.startsWith('//') &&
        !from.startsWith(RouteNames.termsAccept);
    return inside ? from : RouteNames.home;
  }
  return null;
}

/// Re-runs [authRedirect] when the session ends or the terms gate changes.
/// Not on sign-in: the login screens finish their own flow (biometric offer,
/// onboarding) first, and their last navigation meets the gate.
class _AuthRefresh extends ChangeNotifier {
  _AuthRefresh(this._auth, this._path)
    : _signedIn = _auth.session != null,
      _terms = _auth.termsRequired {
    _auth.addListener(_check);
  }

  final AuthController _auth;
  final String Function() _path;
  bool _signedIn;
  bool _terms;

  void _check() {
    final signedIn = _auth.session != null;
    final terms = _auth.termsRequired;
    final ended = _signedIn && !signedIn;
    final gateMoved =
        signedIn && terms != _terms && !_path().startsWith(RouteNames.login);
    _signedIn = signedIn;
    _terms = terms;
    if (ended || gateMoved) notifyListeners();
  }
}

List<RouteBase> _routes(
  InboxPreview inbox,
  AccountSettingsPreview settings,
  AuthController auth, {
  bool storeBuild = false,
}) {
  return <RouteBase>[
    GoRoute(
      path: RouteNames.onboarding,
      redirect: (_, __) {
        String? skipIntro() =>
            auth.remembered != null || auth.introSeen ? RouteNames.login : null;
        if (auth.ready) return skipIntro();
        return auth.initialize().then((_) => skipIntro());
      },
      builder: (_, __) => const OnboardingScreen(),
    ),
    GoRoute(
      path: RouteNames.onboardingRole,
      pageBuilder: (_, state) => _onboardingPage(
        state,
        (context, draft) => RoleSelectionScreen(
          initialRole: draft.role,
          onContinue: (role) {
            draft.update(role: role);
            _nextOnboarding(context, state, draft, RouteNames.onboardingSource);
          },
        ),
      ),
    ),
    GoRoute(
      path: RouteNames.onboardingSource,
      pageBuilder: (_, state) => _onboardingPage(
        state,
        (context, draft) => DiscoverySourceScreen(
          initialSource: draft.source,
          onContinue: (source) {
            draft.update(source: source);
            _nextOnboarding(
              context,
              state,
              draft,
              RouteNames.onboardingInterest,
            );
          },
        ),
      ),
    ),
    GoRoute(
      path: RouteNames.onboardingInterest,
      pageBuilder: (_, state) => _onboardingPage(
        state,
        (context, draft) => InterestSelectionScreen(
          initialInterests: draft.interests,
          onContinue: (interests) {
            draft.update(interests: interests);
            _nextOnboarding(context, state, draft, RouteNames.onboardingGoal);
          },
        ),
      ),
    ),
    GoRoute(
      path: RouteNames.onboardingGoal,
      pageBuilder: (_, state) => _onboardingPage(
        state,
        (context, draft) => GoalSelectionScreen(
          initialGoal: draft.goal,
          onComplete: (goal) {
            draft.update(goal: goal);
            _nextOnboarding(context, state, draft, RouteNames.onboardingReview);
          },
        ),
      ),
    ),
    GoRoute(
      path: RouteNames.onboardingReview,
      redirect: (_, state) =>
          state.extra is OnboardingDraft ||
              OnboardingDraft.isComplete(state.uri.queryParameters)
          ? null
          : RouteNames.onboardingRole,
      pageBuilder: (_, state) => _onboardingPage(
        state,
        (context, draft) => OnboardingReviewScreen(
          draft: draft,
          onBack: () {
            if (context.canPop()) {
              context.pop();
            } else {
              context.push(
                _onboardingUri(RouteNames.onboardingGoal, draft),
                extra: draft,
              );
            }
          },
          onConfirm: () {
            if (auth.api.configured) {
              ProviderScope.containerOf(
                context,
                listen: false,
              ).read(pendingOnboardingProvider.notifier).hold(draft.apiBody);
              if (auth.session != null) {
                enterApp(context, auth);
                return;
              }
            }
            context.push(_onboardingUri(RouteNames.login, draft));
          },
          onEdit: (section) => context.push(
            Uri(
              path: switch (section) {
                OnboardingReviewSection.role => RouteNames.onboardingRole,
                OnboardingReviewSection.source => RouteNames.onboardingSource,
                OnboardingReviewSection.interest =>
                  RouteNames.onboardingInterest,
                OnboardingReviewSection.goal => RouteNames.onboardingGoal,
              },
              queryParameters: {...draft.query, 'edit': 'review'},
            ).toString(),
            extra: draft,
          ),
        ),
      ),
    ),
    StatefulShellRoute.indexedStack(
      builder: (_, state, shell) => MainShell(
        shell: shell,
        inbox: inbox,
        auth: auth,
        currentPath: state.uri.path,
      ),
      branches: [
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: RouteNames.home,
              builder: (_, __) => HomeScreen(
                inbox: inbox,
                illustratedBackground: settings.illustratedHome,
              ),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: RouteNames.jobs,
              builder: (_, __) => ExploreScreen(inbox: inbox),
              routes: [
                GoRoute(
                  path: RouteNames.exploreWorkSegment,
                  builder: (_, __) => ExploreHubScreen.work(inbox: inbox),
                ),
                GoRoute(
                  path: RouteNames.exploreAssetsSegment,
                  builder: (_, __) => ExploreHubScreen.assets(inbox: inbox),
                ),
                GoRoute(
                  path: RouteNames.jobListSegment,
                  builder: (_, __) => JobListScreen(inbox: inbox),
                ),
                GoRoute(
                  path: RouteNames.jobContractsSegment,
                  builder: (_, __) => const ContractsScreen(),
                  routes: [
                    GoRoute(
                      path: RouteNames.contractSegment,
                      builder: (_, state) => ContractDetailScreen(
                        contractId: state.pathParameters['contractId']!,
                      ),
                      routes: [
                        GoRoute(
                          path: RouteNames.contractTermsSegment,
                          builder: (_, state) => ContractTermsScreen(
                            contractId: state.pathParameters['contractId']!,
                          ),
                        ),
                        GoRoute(
                          path: RouteNames.contractBoardSegment,
                          builder: (_, state) => ContractBoardScreen(
                            contractId: state.pathParameters['contractId']!,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: RouteNames.inbox,
              builder: (_, __) => InboxScreen(inbox: inbox),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: RouteNames.profile,
              builder: (_, __) => ProfileScreen(inbox: inbox),
            ),
          ],
        ),
        StatefulShellBranch(
          initialLocation: RouteNames.more,
          routes: [
            GoRoute(
              path: RouteNames.more,
              builder: (_, __) => MoreScreen(inbox: inbox),
            ),
            GoRoute(
              path: RouteNames.wallet,
              builder: (_, __) => WalletBalanceScreen(inbox: inbox),
              routes: [
                GoRoute(
                  path: RouteNames.walletHistorySegment,
                  builder: (_, state) {
                    final type = state.uri.queryParameters['type'];
                    final filter = WalletFlow.values
                        .where((value) => value.name == type)
                        .firstOrNull;
                    return WalletHistoryScreen(
                      key: ValueKey(filter),
                      inbox: inbox,
                      initialFilter: filter,
                    );
                  },
                ),
                GoRoute(
                  path: RouteNames.walletEarningsSegment,
                  builder: (_, __) =>
                      WalletDashboardScreen.earnings(inbox: inbox),
                ),
                GoRoute(
                  path: RouteNames.walletSpendingSegment,
                  builder: (_, __) =>
                      WalletDashboardScreen.spending(inbox: inbox),
                ),
              ],
            ),
          ],
        ),
      ],
    ),
    GoRoute(
      path: RouteNames.chatThread,
      // A server thread may not be loaded yet (opened from a notification).
      redirect: (_, state) =>
          !inbox.remote &&
              inbox.conversation(state.pathParameters['conversationId']) == null
          ? RouteNames.home
          : null,
      builder: (_, state) => ConversationLoader(
        key: ValueKey(state.pathParameters['conversationId']),
        inbox: inbox,
        id: state.pathParameters['conversationId']!,
      ),
    ),
    GoRoute(
      path: RouteNames.notifications,
      builder: (_, __) => NotificationsScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profileEdit,
      builder: (_, __) => EditProfileScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.settings,
      builder: (_, __) => ProvaSettings(
        preview: settings,
        auth: auth.api.configured ? auth : null,
      ),
    ),
    GoRoute(
      path: RouteNames.termsAccept,
      builder: (_, __) => const AcceptTermsScreen(),
    ),
    GoRoute(
      path: RouteNames.settingsDelete,
      builder: (_, __) => const DeleteAccountScreen(),
    ),
    GoRoute(
      path: RouteNames.settingsBlocked,
      builder: (_, __) => BlockedUsersScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.settingsWallets,
      redirect: storeBuild ? (_, __) => RouteNames.settings : null,
      builder: (_, __) => LinkedWalletsScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profileTotp,
      builder: (_, __) => TotpSettingsScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profileSkills,
      builder: (_, __) => SkillTagsScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profilePayout,
      builder: (_, __) => PayoutAccountScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profileKyc,
      builder: (_, __) => KycSettingsScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profileReviews,
      builder: (_, __) => RatingReviewScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.portfolio,
      builder: (_, __) => OnchainPortfolioScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.publicProfile,
      builder: (_, state) => PublicProfileScreen(
        username: state.pathParameters['username']!,
        inbox: inbox,
      ),
    ),
    GoRoute(
      path: RouteNames.publicPortfolio,
      builder: (_, state) => OnchainPortfolioScreen(
        username: state.pathParameters['username']!,
        inbox: inbox,
      ),
    ),
    GoRoute(
      path: RouteNames.login,
      builder: (_, state) => LoginEntryScreen(
        key: ValueKey(state.uri.queryParameters['method']),
        auth: auth,
        chooseMethod: state.uri.queryParameters['method'] == 'choose',
      ),
    ),
    GoRoute(
      path: RouteNames.loginEmail,
      builder: (_, state) => EmailLoginScreen(
        auth: auth.api.configured ? auth : null,
        mfaOnly: state.uri.queryParameters['step'] == 'mfa' && auth.needsMfa,
      ),
    ),
    GoRoute(
      path: RouteNames.loginWallet,
      redirect: storeBuild ? (_, __) => RouteNames.login : null,
      builder: (_, state) => WalletLoginScreen(
        initialProvider: state.uri.queryParameters['provider'],
        auth: auth,
      ),
    ),
    GoRoute(
      path: RouteNames.loginSocial,
      redirect: (_, __) => auth.api.configured && !auth.privy.configured
          ? RouteNames.loginMethods
          : null,
      builder: (_, state) => SocialLoginScreen(
        initialProvider: state.uri.queryParameters['provider'],
        auth: auth,
      ),
    ),
    GoRoute(
      path: RouteNames.projectDetail,
      builder: (_, __) => const ProjectDetailScreen(),
    ),
    GoRoute(
      path: RouteNames.projectAssetDetail,
      builder: (_, state) => AssetLoader(
        assetId: state.pathParameters['assetId']!,
        builder: (asset) => ProjectDetailScreen(
          key: ValueKey(asset.id),
          asset: asset,
          inbox: inbox,
          // PE-1/PE-2: watermarked pages the seller published (D-23 R-4)
          previews: AssetPreviewPages(assetId: asset.id),
        ),
      ),
    ),
    GoRoute(
      path: RouteNames.marketplace,
      builder: (_, state) => MarketplaceScreen(
        inbox: inbox,
        initialQuery: state.uri.queryParameters['q'] ?? '',
        initialKind: AssetKind.fromApi(state.uri.queryParameters['type']),
      ),
    ),
    GoRoute(
      path: RouteNames.reportAsset,
      builder: (_, state) =>
          ReportAssetScreen(assetId: state.pathParameters['assetId']!),
    ),
    GoRoute(
      path: RouteNames.checkout,
      // The Play build has no in-app purchase (ADR-055), even by deep link.
      redirect: storeBuild
          ? (_, state) =>
                RouteNames.projectDetailPath(state.pathParameters['assetId']!)
          : null,
      builder: (_, state) => AssetLoader(
        assetId: state.pathParameters['assetId']!,
        builder: (asset) => CheckoutScreen(asset: asset),
      ),
    ),
    GoRoute(
      path: RouteNames.orders,
      builder: (_, __) => const MyOrdersScreen(),
    ),
    GoRoute(
      path: RouteNames.licenses,
      builder: (_, __) => const MyLicensesScreen(),
    ),
    GoRoute(
      path: RouteNames.licenseVerify,
      builder: (_, __) => const LicenseVerifyScreen(),
    ),
    GoRoute(
      path: RouteNames.licenseDetail,
      builder: (_, state) =>
          LicenseDetailScreen(code: state.pathParameters['code']!),
    ),
    GoRoute(path: RouteNames.cases, builder: (_, __) => const CasesScreen()),
    GoRoute(
      path: RouteNames.caseDetail,
      builder: (_, state) =>
          CaseDetailScreen(caseNo: state.pathParameters['caseNo']!),
    ),
    GoRoute(
      path: RouteNames.orderDetail,
      builder: (_, state) => OrderDetailScreen(
        orderId: state.pathParameters['orderId']!,
        inbox: inbox,
      ),
    ),
    GoRoute(
      path: RouteNames.nftOwnership,
      // The static page is the demo; signed in, NFTs live per asset.
      builder: (_, __) => Consumer(
        builder: (_, ref, __) => ref.watch(appConfigProvider).apiConfigured
            ? const MyAssetsScreen()
            : const NftOwnershipScreen(),
      ),
    ),
    GoRoute(
      path: RouteNames.nftProof,
      builder: (_, state) =>
          NftProofScreen(assetId: state.pathParameters['assetId']!),
    ),
    GoRoute(
      path: RouteNames.myAssets,
      builder: (_, __) => const MyAssetsScreen(),
    ),
    GoRoute(
      path: RouteNames.editAsset,
      builder: (_, state) =>
          EditAssetScreen(assetId: state.pathParameters['assetId']!),
    ),
    GoRoute(
      path: RouteNames.editLicenses,
      builder: (_, state) =>
          EditLicensesScreen(assetId: state.pathParameters['assetId']!),
    ),
    GoRoute(
      path: RouteNames.jobCreate,
      builder: (_, state) => CreateJobScreen(
        initialBudget: switch (state.extra) {
          JobBudget budget => budget,
          _ => null,
        },
      ),
    ),
    GoRoute(
      path: RouteNames.jobEdit,
      builder: (_, state) => CreateJobScreen(
        key: ValueKey(state.pathParameters['jobId']),
        jobId: state.pathParameters['jobId'],
      ),
    ),
    GoRoute(
      path: RouteNames.billing,
      builder: (_, __) => const BillingScreen(),
    ),
    GoRoute(
      path: RouteNames.jobManage,
      builder: (_, __) => const ManageJobsScreen(),
    ),
    GoRoute(
      path: RouteNames.jobPricing,
      builder: (_, state) => JobPricingScreen(
        inbox: inbox,
        returnToDraft: state.uri.queryParameters['draft'] == '1',
        seed: switch (state.extra) {
          JobPricingSeed seed => seed,
          _ => null,
        },
      ),
    ),
    GoRoute(
      path: RouteNames.jobRecommendations,
      builder: (_, __) => const JobRecommendationsScreen(),
    ),
    GoRoute(
      path: RouteNames.jobStatus,
      builder: (_, state) => JobStatusScreen(
        key: ValueKey(state.pathParameters['jobId']),
        jobId: state.pathParameters['jobId']!,
        inbox: inbox,
      ),
    ),
    GoRoute(
      path: RouteNames.jobMatching,
      builder: (_, state) => AiMatchingScreen(
        key: ValueKey(state.uri.queryParameters['job']),
        jobId: state.uri.queryParameters['job'],
      ),
    ),
    GoRoute(
      path: RouteNames.jobApplications,
      builder: (_, __) => const JobApplicationsScreen(),
    ),
    GoRoute(
      path: RouteNames.jobDetail,
      builder: (_, state) => JobApplicationScreen(
        key: ValueKey(state.pathParameters['jobId']),
        jobId: state.pathParameters['jobId']!,
      ),
    ),
  ];
}

/// Onboarding steps share the same chrome, so a short cross-fade keeps the
/// header, progress and CTA visually still while only the content changes.
Page<void> _onboardingPage(
  GoRouterState state,
  Widget Function(BuildContext, OnboardingDraft) builder,
) => CustomTransitionPage<void>(
  key: state.pageKey,
  transitionDuration: const Duration(milliseconds: 280),
  reverseTransitionDuration: const Duration(milliseconds: 240),
  // Slide in from the right on next, back out to the right on back; the
  // page underneath shifts a little left so the steps read as a carousel.
  transitionsBuilder: (_, animation, secondary, child) => SlideTransition(
    position: Tween(
      begin: const Offset(1, 0),
      end: Offset.zero,
    ).animate(CurvedAnimation(parent: animation, curve: Curves.easeOutCubic)),
    child: SlideTransition(
      position: Tween(
        begin: Offset.zero,
        end: const Offset(-0.25, 0),
      ).animate(CurvedAnimation(parent: secondary, curve: Curves.easeOutCubic)),
      child: child,
    ),
  ),
  child: OnboardingDraftView(
    key: ValueKey(state.uri.toString()),
    draft: state.extra is OnboardingDraft
        ? state.extra! as OnboardingDraft
        : null,
    initialQuery: state.uri.queryParameters,
    builder: builder,
  ),
);

String _onboardingUri(String path, OnboardingDraft draft) =>
    Uri(path: path, queryParameters: draft.query).toString();

void _nextOnboarding(
  BuildContext context,
  GoRouterState state,
  OnboardingDraft draft,
  String nextPath,
) {
  // A second tap before the next page is built must not push it twice: the
  // router has already moved on, while this page is still on screen.
  if (GoRouter.of(context).state.uri.path != state.uri.path) return;
  if (state.uri.queryParameters['edit'] == 'review' && context.canPop()) {
    context.pop();
  } else {
    context.push(_onboardingUri(nextPath, draft), extra: draft);
  }
}

/// Listed asset named by `:assetId`, null when unknown.
