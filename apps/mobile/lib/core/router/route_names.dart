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
  static const String loginMethods = '$login?method=choose';
  static const String loginEmail = '/login/email';
  static const String loginMfa = '$loginEmail?step=mfa';
  static const String loginWallet = '/login/wallet';
  static const String loginSocial = '/login/social';
  static const String home = '/home';
  static const String more = '/more';
  static const String wallet = '/wallet';
  static const String walletHistorySegment = 'history';
  static const String walletEarningsSegment = 'earnings';
  static const String walletSpendingSegment = 'spending';
  static const String walletHistory = '$wallet/$walletHistorySegment';
  static const String walletEarnings = '$wallet/$walletEarningsSegment';
  static const String walletSpending = '$wallet/$walletSpendingSegment';
  static const String _chat = '/chat';
  static const String inbox = _chat;
  static const String chatThread = '$_chat/:conversationId';
  static const String notifications = '/notifications';
  static const String profile = '/profile';
  static const String termsAccept = '/terms/accept';
  static const String settings = '/settings';
  static const String settingsWallets = '/settings/wallets';
  static const String settingsBlocked = '/settings/blocked';
  static const String settingsDelete = '/settings/delete-account';
  static const String profileEdit = '/profile/edit';
  static const String profileTotp = '/profile/security/totp';
  static const String profileSkills = '/profile/skills';
  static const String profileKyc = '/profile/kyc';
  static const String profilePayout = '/profile/payout';
  static const String profileReviews = '/profile/reviews';
  static const String portfolio = '/profile/portfolio';
  static const String publicProfile = '/profiles/:username';
  static const String publicPortfolio = '/profiles/:username/portfolio';
  static String publicProfileOf(String username) =>
      '/profiles/${Uri.encodeComponent(username)}';
  static String publicPortfolioOf(String username) =>
      '${publicProfileOf(username)}/portfolio';

  /// The sample profile of the demo build.
  static const String demoPublicProfile = '/profiles/linhdao';
  static const String projectDetail = '/project';
  static const String projectAssetDetail = '$projectDetail/:assetId';
  static const String marketplace = '/marketplace';
  static const String _checkout = '/checkout';
  static const String checkout = '$_checkout/:assetId';
  static const String orders = '/orders';
  static const String orderDetail = '$orders/:orderId';
  static const String nftOwnership = '/nft';
  static const String nftProof = '/nft/:assetId';
  static String nftProofPath(String assetId) =>
      '$nftOwnership/${Uri.encodeComponent(assetId)}';

  /// Seller's assets (T9).
  static const String myAssets = '/my-assets';
  static const String editAsset = '/my-assets/:assetId/edit';
  static String editAssetPath(String assetId) =>
      '$myAssets/${Uri.encodeComponent(assetId)}/edit';
  static const String editLicenses = '/my-assets/:assetId/licenses';
  static String editLicensesPath(String assetId) =>
      '$myAssets/${Uri.encodeComponent(assetId)}/licenses';
  static const String jobs = '/jobs';
  static const String exploreWorkSegment = 'workspace';
  static const String exploreAssetsSegment = 'assets';
  static const String jobListSegment = 'list';
  static const String jobContractsSegment = 'contracts';
  static const String exploreWork = '$jobs/$exploreWorkSegment';
  static const String exploreAssets = '$jobs/$exploreAssetsSegment';
  static const String jobList = '$jobs/$jobListSegment';
  static const String jobContracts = '$jobs/$jobContractsSegment';

  /// One contract (T7), under the jobs tab; its terms editor (client).
  static const String contractSegment = ':contractId';
  static const String contractTermsSegment = 'terms';
  static const String contractBoardSegment = 'board';
  static const String jobCreate = '/jobs/new';
  static const String _jobEdit = '/jobs/edit';
  static const String jobEdit = '$_jobEdit/:jobId';
  static const String jobMatching = '/jobs/matching';
  static const String _jobDetail = '/jobs/view';

  /// A job's detail and proposal form (T4 NDA gate).
  static const String jobDetail = '$_jobDetail/:jobId';
  static const String jobApplications = '/jobs/applications';
  static const String jobManage = '/jobs/manage';
  static const String billing = '/billing';
  static const String jobPricing = '/jobs/price-suggestion';
  static const String jobRecommendations = '/jobs/recommendations';
  static const String _jobStatus = '/jobs/status';
  static const String jobStatus = '$_jobStatus/:jobId';

  static String chatThreadPath(String id) =>
      '$_chat/${Uri.encodeComponent(id)}';

  /// Marketplace opened on a search and/or asset type (`source_code`…).
  static String marketplacePath({String query = '', String? type}) => Uri(
    path: marketplace,
    queryParameters: {
      if (query.trim().isNotEmpty) 'q': query.trim(),
      if (type != null) 'type': type,
    },
  ).toString();

  static String checkoutPath(String assetId) =>
      '$_checkout/${Uri.encodeComponent(assetId)}';

  static const String reportAsset = '$projectDetail/:assetId/report';
  static String reportAssetPath(String assetId) =>
      '${projectDetailPath(assetId)}/report';
  static String projectDetailPath(String assetId) =>
      '$projectDetail/${Uri.encodeComponent(assetId)}';

  static String orderDetailPath(String id) =>
      '$orders/${Uri.encodeComponent(id)}';

  static String jobEditPath(String id) =>
      '$_jobEdit/${Uri.encodeComponent(id)}';

  /// AI matching for one of my jobs (T6).
  static String jobMatchingFor(String id) =>
      Uri(path: jobMatching, queryParameters: {'job': id}).toString();
  static String jobDetailPath(String id) =>
      '$_jobDetail/${Uri.encodeComponent(id)}';
  static String jobStatusPath(String id) =>
      '$_jobStatus/${Uri.encodeComponent(id)}';

  /// Order disputes (T11).
  static const String licenses = '/licenses';
  static const String licenseVerify = '/licenses/verify';
  static const String licenseDetail = '/licenses/:code';
  static String licenseDetailPath(String code) =>
      '$licenses/${Uri.encodeComponent(code)}';
  static const String cases = '/cases';
  static const String caseDetail = '/cases/:caseNo';
  static String casePath(String no) => '$cases/${Uri.encodeComponent(no)}';

  static String contractPath(String id) =>
      '$jobContracts/${Uri.encodeComponent(id)}';
  static String contractTermsPath(String id) =>
      '${contractPath(id)}/$contractTermsSegment';
  static String contractBoardPath(String id) =>
      '${contractPath(id)}/$contractBoardSegment';
}
