import 'package:go_router/go_router.dart';

import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/email_login_screen.dart';
import '../../features/auth/presentation/wallet_login_screen.dart';
import '../../features/auth/presentation/social_login_screen.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/jobs/data/job_preview.dart';
import '../../features/jobs/presentation/ai_matching_screen.dart';
import '../../features/jobs/presentation/create_job_screen.dart';
import '../../features/jobs/presentation/job_application_screen.dart';
import '../../features/jobs/presentation/job_list_screen.dart';
import '../../features/nft/presentation/nft_ownership_screen.dart';
import '../../features/onboarding/presentation/onboarding_screen.dart';
import '../../features/project/presentation/project_detail_screen.dart';
import 'route_names.dart';

/// Top-level `GoRouter` for the Prova mobile app.
///
/// Routes are intentionally flat (no shell route yet) — the bottom navigation
/// on the home screen is local state for this mockup pass.
final GoRouter appRouter = GoRouter(
  initialLocation: RouteNames.onboarding,
  routes: <GoRoute>[
    GoRoute(
      path: RouteNames.onboarding,
      builder: (_, __) => const OnboardingScreen(),
    ),
    GoRoute(
      path: RouteNames.home,
      builder: (_, __) => const HomeScreen(),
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
  ],
);
