/// Canonical route paths for the app. Use these constants instead of
/// hard-coding path strings in callers (`context.go(RouteNames.home)` etc.).
class RouteNames {
  RouteNames._();

  static const String onboarding = '/';
  static const String onboardingRole = '/onboarding/role';
  static const String onboardingSource = '/onboarding/source';
  static const String onboardingInterest = '/onboarding/interest';
  static const String onboardingGoal = '/onboarding/goal';
  static const String onboardingReview = '/onboarding/review';
  static const String login = '/login';
  static const String loginEmail = '/login/email';
  static const String loginWallet = '/login/wallet';
  static const String loginSocial = '/login/social';
  static const String home = '/home';
  static const String _chat = '/chat';
  static const String chatThread = '$_chat/:conversationId';
  static const String notifications = '/notifications';
  static const String profile = '/profile';
  static const String profileEdit = '/profile/edit';
  static const String portfolio = '/profile/portfolio';
  static const String publicProfile = '/profiles/linhdao';
  static const String publicPortfolio = '/profiles/linhdao/portfolio';
  static const String projectDetail = '/project';
  static const String nftOwnership = '/nft';
  static const String jobs = '/jobs';
  static const String jobCreate = '/jobs/new';
  static const String jobMatching = '/jobs/matching';
  static const String jobApply = '/jobs/apply';

  static String chatThreadPath(String id) =>
      '$_chat/${Uri.encodeComponent(id)}';
}
