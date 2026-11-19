import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_repository.dart';

final vy = Profile(
  id: 'p-vy',
  username: 'vy',
  displayName: 'Trọng Vỹ',
  headline: 'Flutter developer',
  bio: 'Xây ứng dụng di động.',
  location: 'Đà Nẵng',
  country: 'VN',
  kycVerified: true,
  ratingAvg: 4.8,
  ratingCount: 5,
  skills: const [
    ProfileSkill(skillId: 's-flutter', name: 'Flutter'),
    ProfileSkill(skillId: 's-dart', name: 'Dart'),
  ],
  createdAt: DateTime.utc(2026, 10),
);

ProfileActivity activity(int i) => ProfileActivity(
  id: 'a-$i',
  kind: 'nft_minted',
  title: 'Hoạt động $i',
  at: DateTime.utc(2026, 11, 10 - i),
  txHash: '0x${'ab' * 32}',
  chainId: 43113,
);

/// In-memory profiles; [calls] records what screens asked for.
class FakeProfileRepository implements ProfileRepository {
  FakeProfileRepository({Profile? me}) : me_ = me ?? vy;

  Profile me_;
  final calls = <String>[];
  final publics = <String, Profile>{};
  Object? meError;
  ProfileOverview overviewPage = ProfileOverview(
    ratingAverage: 4.8,
    reviewCount: 5,
    completedProjects: 7,
    nftsOwned: 3,
    linkedWallets: 2,
    reputationScore: 88,
    earnings: const [Money(currency: 'VND', amount: '12500000')],
    activities: [activity(1), activity(2)],
    nextCursor: 'c2',
  );
  List<ProfileActivity> moreActivities = [activity(3)];
  List<PortfolioItem> items = const [
    PortfolioItem(
      id: 'n1',
      kind: PortfolioKind.nftOwned,
      title: 'NFT Một',
      tokenId: '7',
    ),
    PortfolioItem(
      id: 'l1',
      kind: PortfolioKind.assetListed,
      title: 'Template Đang Bán',
    ),
    PortfolioItem(
      id: 's1',
      kind: PortfolioKind.assetSold,
      title: 'Template Đã Bán',
    ),
  ];
  List<ProfileReview> received = [
    ProfileReview(
      id: 'r1',
      rating: 5,
      comment: 'Làm rất tốt',
      reviewerDisplayName: 'An',
      createdAt: DateTime.utc(2026, 11, 2),
    ),
  ];
  List<ReviewEligibility> eligible = [];
  List<CatalogSkill> skills = const [
    CatalogSkill(id: 's-flutter', name: 'Flutter', category: 'mobile'),
    CatalogSkill(id: 's-dart', name: 'Dart', category: 'mobile'),
    CatalogSkill(id: 's-go', name: 'Go', category: 'backend'),
  ];
  Map<String, Object> failures = {};

  Future<T> _call<T>(String name, T Function() value) async {
    calls.add(name);
    final failure = failures[name.split(':').first];
    if (failure != null) throw failure;
    return value();
  }

  @override
  Future<Profile> me() => _call('me', () {
    if (meError != null) throw meError!;
    return me_;
  });

  @override
  Future<Profile> public(String username) => _call(
    'public:$username',
    () =>
        publics[username] ??
        (throw const ApiException(
          status: 404,
          code: 'PROFILE_NOT_FOUND',
          message: 'Không tìm thấy hồ sơ.',
        )),
  );

  @override
  Future<Profile> update(Map<String, String> changes) =>
      _call('update:${changes.keys.join(',')}', () {
        String? v(String k, String? old) => changes.containsKey(k)
            ? (changes[k]!.isEmpty ? null : changes[k])
            : old;
        return me_ = me_.copyWith(
          displayName: v('display_name', me_.displayName),
          headline: v('headline', me_.headline),
          bio: v('bio', me_.bio),
          username: changes['username'] ?? me_.username,
          location: v('location', me_.location),
          country: v('country', me_.country),
          timezone: v('timezone', me_.timezone),
          contactEmail: v('contact_email', me_.contactEmail),
          github: v('github', me_.github),
          twitter: v('twitter', me_.twitter),
          telegram: v('telegram', me_.telegram),
          portfolioUrl: v('portfolio_url', me_.portfolioUrl),
        );
      });

  @override
  Future<String?> uploadAvatar(List<int> bytes, String filename) =>
      _call('avatar:$filename', () {
        me_ = me_.copyWith(avatarUrl: 'https://cdn.example/new.png');
        return me_.avatarUrl;
      });

  @override
  Future<bool> usernameAvailable(String username) =>
      _call('available:$username', () => username != 'taken');

  @override
  Future<List<CatalogSkill>> catalog() => _call('catalog', () => skills);

  List<ProfileSkill> savedSkills = const [];

  @override
  Future<ProfileSkill> proposeSkill(String name, String category) => _call(
    'propose:$name:$category',
    () => ProfileSkill(
      skillId: 'p-$name',
      name: name,
      category: category,
      status: 'pending',
    ),
  );

  @override
  Future<void> setSkills(List<ProfileSkill> skills) =>
      _call('skills:${skills.map((s) => s.skillId).join(',')}', () {
        savedSkills = skills;
        me_ = me_.copyWith(skills: skills);
      });

  @override
  Future<ProfileOverview> overview({String? cursor}) => _call(
    'overview:${cursor ?? ''}',
    () => cursor == null
        ? overviewPage
        : ProfileOverview(activities: moreActivities),
  );

  @override
  Future<PortfolioPage> portfolio(
    String username, {
    PortfolioKind? kind,
    int offset = 0,
  }) => _call(
    'portfolio:$username:${kind?.api ?? ''}',
    () => PortfolioPage(
      items: [
        for (final i in items)
          if (kind == null || i.kind == kind) i,
      ],
      counts: {
        for (final k in PortfolioKind.values)
          k: items.where((i) => i.kind == k).length,
      },
    ),
  );

  @override
  Future<List<ProfileReview>> reviews(String username, {int offset = 0}) =>
      _call('reviews:$username', () => received);

  @override
  Future<List<ReviewEligibility>> eligibility() =>
      _call('eligibility', () => eligible);

  @override
  Future<void> createReview(String escrowId, int rating, String comment) =>
      _call('review:$escrowId:$rating:$comment', () {
        eligible = [
          for (final e in eligible)
            if (e.escrowId != escrowId) e,
        ];
      });
}
