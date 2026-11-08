import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/email_login_screen.dart';
import '../../features/auth/presentation/wallet_login_screen.dart';
import '../../features/auth/presentation/social_login_screen.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/inbox/data/inbox_preview.dart';
import '../../features/inbox/presentation/conversation_screen.dart';
import '../../features/inbox/presentation/notifications_screen.dart';
import '../../features/jobs/data/job_preview.dart';
import '../../features/jobs/presentation/ai_matching_screen.dart';
import '../../features/jobs/presentation/create_job_screen.dart';
import '../../features/jobs/presentation/job_application_screen.dart';
import '../../features/jobs/presentation/job_list_screen.dart';
import '../../features/nft/presentation/nft_ownership_screen.dart';
import '../../features/onboarding/presentation/onboarding_screen.dart';
import '../../features/profile/data/profile_preview.dart';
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
import 'route_names.dart';

/// Top-level `GoRouter` for the Prova mobile app.
///
/// Routes are intentionally flat (no shell route yet) — the bottom navigation
/// on the home screen is local state for this mockup pass.
final GoRouter appRouter = createAppRouter();

GoRouter createAppRouter({String initialLocation = RouteNames.onboarding}) =>
    GoRouter(
      initialLocation: initialLocation,
      routes: _routes(InboxPreview(), ProfilePreview()),
    );

List<GoRoute> _routes(InboxPreview inbox, ProfilePreview profile) {
  return <GoRoute>[
    GoRoute(
      path: RouteNames.onboarding,
      builder: (_, __) => const OnboardingScreen(),
    ),
    GoRoute(
      path: RouteNames.onboardingRole,
      builder: (_, state) => _withDraft(
          state,
          (context, draft) => RoleSelectionScreen(
                initialRole: draft.role,
                onContinue: (role) {
                  draft.update(role: role);
                  _nextOnboarding(
                      context, state, draft, RouteNames.onboardingSource);
                },
              )),
    ),
    GoRoute(
      path: RouteNames.onboardingSource,
      builder: (_, state) => _withDraft(
          state,
          (context, draft) => DiscoverySourceScreen(
                initialSource: draft.source,
                onContinue: (source) {
                  draft.update(source: source);
                  _nextOnboarding(
                      context, state, draft, RouteNames.onboardingInterest);
                },
              )),
    ),
    GoRoute(
      path: RouteNames.onboardingInterest,
      builder: (_, state) => _withDraft(
          state,
          (context, draft) => InterestSelectionScreen(
                initialInterest: draft.interest,
                onContinue: (interest) {
                  draft.update(interest: interest);
                  _nextOnboarding(
                      context, state, draft, RouteNames.onboardingGoal);
                },
              )),
    ),
    GoRoute(
      path: RouteNames.onboardingGoal,
      builder: (_, state) => _withDraft(
          state,
          (context, draft) => GoalSelectionScreen(
                initialGoal: draft.goal,
                onComplete: (goal) {
                  draft.update(goal: goal);
                  _nextOnboarding(
                      context, state, draft, RouteNames.onboardingReview);
                },
              )),
    ),
    GoRoute(
      path: RouteNames.onboardingReview,
      redirect: (_, state) => state.extra is OnboardingDraft ||
              OnboardingDraft.isComplete(state.uri.queryParameters)
          ? null
          : RouteNames.onboardingRole,
      builder: (_, state) => _withDraft(
          state,
          (context, draft) => OnboardingReviewScreen(
                draft: draft,
                onBack: () {
                  if (context.canPop()) {
                    context.pop();
                  } else {
                    context.push(
                        _onboardingUri(RouteNames.onboardingGoal, draft),
                        extra: draft);
                  }
                },
                onConfirm: () =>
                    context.push(_onboardingUri(RouteNames.login, draft)),
                onEdit: (section) => context.push(
                    Uri(
                      path: switch (section) {
                        OnboardingReviewSection.role =>
                          RouteNames.onboardingRole,
                        OnboardingReviewSection.source =>
                          RouteNames.onboardingSource,
                        OnboardingReviewSection.interest =>
                          RouteNames.onboardingInterest,
                        OnboardingReviewSection.goal =>
                          RouteNames.onboardingGoal,
                      },
                      queryParameters: {...draft.query, 'edit': 'review'},
                    ).toString(),
                    extra: draft),
              )),
    ),
    GoRoute(
      path: RouteNames.home,
      builder: (_, __) => HomeScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.chatThread,
      redirect: (_, state) =>
          inbox.conversation(state.pathParameters['conversationId']) == null
              ? RouteNames.home
              : null,
      builder: (_, state) {
        final conversation = inbox.conversation(
          state.pathParameters['conversationId'],
        )!;
        return ConversationScreen(
          key: ValueKey(conversation.id),
          inbox: inbox,
          conversation: conversation,
        );
      },
    ),
    GoRoute(
      path: RouteNames.notifications,
      builder: (_, __) => NotificationsScreen(inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profile,
      builder: (_, __) => ProfileScreen(profile: profile, inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.profileEdit,
      builder: (_, __) => EditProfileScreen(profile: profile, inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.portfolio,
      builder: (_, __) =>
          OnchainPortfolioScreen(owner: ProfileSample.minh, inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.publicProfile,
      builder: (_, __) => PublicProfileScreen(profile: profile, inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.publicPortfolio,
      builder: (_, __) =>
          OnchainPortfolioScreen(owner: ProfileSample.linh, inbox: inbox),
    ),
    GoRoute(
      path: RouteNames.login,
      builder: (_, __) => const LoginScreen(),
    ),
    GoRoute(
        path: RouteNames.loginEmail,
        builder: (_, __) => const EmailLoginScreen()),
    GoRoute(
        path: RouteNames.loginWallet,
        builder: (_, state) => WalletLoginScreen(
            initialProvider: state.uri.queryParameters['provider'])),
    GoRoute(
        path: RouteNames.loginSocial,
        builder: (_, state) => SocialLoginScreen(
            initialProvider: state.uri.queryParameters['provider'])),
    GoRoute(
      path: RouteNames.projectDetail,
      builder: (_, __) => const ProjectDetailScreen(),
    ),
    GoRoute(
      path: RouteNames.nftOwnership,
      builder: (_, __) => const NftOwnershipScreen(),
    ),
    GoRoute(path: RouteNames.jobs, builder: (_, __) => const JobListScreen()),
    GoRoute(
        path: RouteNames.jobCreate,
        builder: (_, __) => const CreateJobScreen()),
    GoRoute(
        path: RouteNames.jobMatching,
        builder: (_, state) => state.extra is JobPreview
            ? AiMatchingScreen(job: state.extra! as JobPreview)
            : const AiMatchingScreen()),
    GoRoute(
        path: RouteNames.jobApply,
        builder: (_, state) => JobApplicationScreen(
            job: state.extra is JobPreview
                ? state.extra! as JobPreview
                : JobPreview.samples.first)),
  ];
}

Widget _withDraft(GoRouterState state,
        Widget Function(BuildContext, OnboardingDraft) builder) =>
    OnboardingDraftView(
      key: ValueKey(state.uri.toString()),
      draft: state.extra is OnboardingDraft
          ? state.extra! as OnboardingDraft
          : null,
      initialQuery: state.uri.queryParameters,
      builder: builder,
    );

String _onboardingUri(String path, OnboardingDraft draft) =>
    Uri(path: path, queryParameters: draft.query).toString();

void _nextOnboarding(BuildContext context, GoRouterState state,
    OnboardingDraft draft, String nextPath) {
  if (state.uri.queryParameters['edit'] == 'review' && context.canPop()) {
    context.pop();
  } else {
    context.push(_onboardingUri(nextPath, draft), extra: draft);
  }
}
