import 'package:go_router/go_router.dart';

import '../../features/home/presentation/home_screen.dart';
import '../../features/nft/presentation/nft_ownership_screen.dart';
import '../../features/onboarding/presentation/onboarding_screen.dart';
import '../../features/project/presentation/project_detail_screen.dart';
import 'route_names.dart';

/// Top-level `GoRouter` for the FDASmart mobile app.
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
      path: RouteNames.projectDetail,
      builder: (_, __) => const ProjectDetailScreen(),
    ),
    GoRoute(
      path: RouteNames.nftOwnership,
      builder: (_, __) => const NftOwnershipScreen(),
    ),
  ],
);
