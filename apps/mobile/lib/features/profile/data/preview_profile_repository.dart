// vi-only-file: preview-mode demo data stands in for user content.
import 'profile_models.dart';
import 'profile_preview.dart';
import 'profile_repository.dart';

/// The demo build (no `PROVA_API_BASE_URL`): the bundled sample profiles,
/// edits kept in memory. Image fields hold sample image names.
class PreviewProfileRepository implements ProfileRepository {
  PreviewProfileRepository()
    : _me = _profile(ProfileSample.minh, 'minh-profile');

  Profile _me;
  final _reviewed = <String>{};

  static Profile _profile(ProfileSample s, String avatar) => Profile(
    id: s.username,
    username: s.username,
    displayName: s.username == 'minhnguyen' ? 'Minh Nguyễn' : 'Linh Đào',
    headline: s.role.replaceAll('  •  ', ' • '),
    bio: s.details.bio,
    location: s.location,
    avatarUrl: avatar,
    kycVerified: true,
    kycStatus: 'approved',
    ratingAvg: double.parse(s.rating),
    ratingCount: int.parse(s.reviews),
    skills: [
      for (final name in s.details.skills)
        ProfileSkill(skillId: name.toLowerCase(), name: name),
    ],
  );

  ProfileSample _sample(String username) =>
      username == 'linhdao' ? ProfileSample.linh : ProfileSample.minh;

  @override
  Future<Profile> me() async => _me;

  @override
  Future<Profile> public(String username) async =>
      username == _me.username ? _me : _profile(ProfileSample.linh, 'linh');

  @override
  Future<Profile> update(Map<String, String> changes) async {
    String? v(String key, String? old) => changes.containsKey(key)
        ? (changes[key]!.isEmpty ? null : changes[key])
        : old;
    return _me = _me.copyWith(
      displayName: v('display_name', _me.displayName),
      headline: v('headline', _me.headline),
      bio: v('bio', _me.bio),
      country: v('country', _me.country),
      location: v('location', _me.location),
      timezone: v('timezone', _me.timezone),
      contactEmail: v('contact_email', _me.contactEmail),
      github: v('github', _me.github),
      twitter: v('twitter', _me.twitter),
      telegram: v('telegram', _me.telegram),
      portfolioUrl: v('portfolio_url', _me.portfolioUrl),
    );
  }

  @override
  Future<String?> uploadAvatar(List<int> bytes, String filename) async =>
      _me.avatarUrl;

  @override
  Future<bool> usernameAvailable(String username) async => true;

  @override
  Future<List<CatalogSkill>> catalog() async => [
    for (final name in {
      ..._sampleCatalog,
      ...ProfileSample.minh.details.skills,
      ...ProfileSample.linh.details.skills,
    })
      CatalogSkill(id: name.toLowerCase(), name: name, category: ''),
  ];

  @override
  Future<ProfileSkill> proposeSkill(String name, String category) async =>
      ProfileSkill(
        skillId: name.toLowerCase(),
        name: name,
        category: category,
        status: 'pending',
      );

  @override
  Future<void> setSkills(List<ProfileSkill> skills) async {
    _me = _me.copyWith(skills: skills);
  }

  @override
  Future<ProfileOverview> overview({String? cursor}) async {
    const s = ProfileSample.minh;
    return ProfileOverview(
      ratingAverage: double.parse(s.rating),
      reviewCount: int.parse(s.reviews),
      completedProjects: int.parse(s.sold),
      nftsOwned: s.nfts.length,
      linkedWallets: 1,
      earnings: const [Money(currency: 'VND', amount: '312500000')],
      activities: [
        for (final (i, n) in s.nfts.indexed)
          ProfileActivity(
            id: 'demo-$i',
            kind: 'nft_minted',
            title: 'Mint NFT ${n.title}',
            at: DateTime(2026, 10, 20 - i),
          ),
      ],
    );
  }

  @override
  Future<PortfolioPage> portfolio(
    String username, {
    PortfolioKind? kind,
    int offset = 0,
  }) async {
    final s = _sample(username);
    final nfts = [
      for (final n in s.nfts)
        PortfolioItem(
          id: '${s.username}-${n.token}',
          kind: PortfolioKind.nftOwned,
          title: n.title,
          thumbnailUrl: n.image,
          tokenId: n.token.replaceFirst('#', ''),
        ),
    ];
    final assets = [
      for (final a in s.assets)
        PortfolioItem(
          id: '${s.username}-${a.image}',
          kind: s == ProfileSample.minh
              ? PortfolioKind.assetSold
              : PortfolioKind.assetListed,
          title: a.title,
          thumbnailUrl: a.image,
        ),
    ];
    final all = [...nfts, ...assets];
    return PortfolioPage(
      items: offset > 0
          ? const []
          : [
              for (final i in all)
                if (kind == null || i.kind == kind) i,
            ],
      counts: {
        PortfolioKind.nftOwned: nfts.length,
        PortfolioKind.assetSold: s == ProfileSample.minh ? assets.length : 0,
        PortfolioKind.assetListed: s == ProfileSample.minh ? 0 : assets.length,
      },
    );
  }

  @override
  Future<List<ProfileReview>> reviews(
    String username, {
    int offset = 0,
  }) async => offset > 0
      ? const []
      : [
          ProfileReview(
            id: 'demo-r1',
            rating: 5,
            comment: 'Giao đúng hạn, mã nguồn sạch.',
            roleOfReviewer: 'buyer',
            reviewerDisplayName: 'Linh Đào',
            createdAt: DateTime(2026, 10, 12),
          ),
          ProfileReview(
            id: 'demo-r2',
            rating: 4,
            comment: 'Hỗ trợ nhiệt tình.',
            roleOfReviewer: 'buyer',
            reviewerDisplayName: 'Khách hàng mẫu',
            createdAt: DateTime(2026, 9, 28),
          ),
        ];

  @override
  Future<List<ReviewEligibility>> eligibility() async => [
    if (!_reviewed.contains('demo-order'))
      ReviewEligibility(
        escrowId: 'demo-order',
        buyerId: _me.id!,
        sellerId: 'linhdao',
        completedAt: DateTime(2026, 11, 1),
        reviewDeadline: DateTime(2026, 12, 1),
        amount: const Money(currency: 'VND', amount: '1250000'),
      ),
  ];

  @override
  Future<void> createReview(
    String escrowId,
    int rating,
    String comment,
  ) async => _reviewed.add(escrowId);
}

/// The skill suggestions the demo has always offered.
const _sampleCatalog = [
  'JavaScript',
  'TypeScript',
  'Python',
  'Node.js',
  'Figma',
  'MongoDB',
  'AWS',
  'Docker',
  'Blockchain',
  'DeFi',
  'NFT',
  'Product Design',
  'React',
  'Next.js',
  'Smart Contract',
  'UI/UX',
  'Solidity',
  'Web3',
  'Tailwind CSS',
  'Flutter',
  'Git',
  'PostgreSQL',
];
