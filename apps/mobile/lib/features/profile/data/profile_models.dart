import 'package:freezed_annotation/freezed_annotation.dart';

part 'profile_models.freezed.dart';

/// A profile: the owner's (`GET /profiles/me`) or anyone's public one
/// (`GET /profiles/:username`). Empty strings from the server become null.
@freezed
abstract class Profile with _$Profile {
  const Profile._();

  const factory Profile({
    required String username,
    String? id,
    String? displayName,
    String? headline,
    String? bio,
    String? country,
    String? location,
    String? timezone,
    String? contactEmail,
    String? github,
    String? twitter,
    String? telegram,
    String? portfolioUrl,

    /// An `https` URL, or a bundled sample image name in the demo.
    String? avatarUrl,
    String? kycStatus,
    @Default(false) bool kycVerified,
    @Default(0) double ratingAvg,
    @Default(0) int ratingCount,
    @Default(<ProfileSkill>[]) List<ProfileSkill> skills,
    DateTime? createdAt,
  }) = _Profile;

  factory Profile.fromApi(Map<String, Object?> j) {
    final urls = j['avatar_urls'];
    return Profile(
      id: _text(j['id']),
      username: j['username']! as String,
      displayName: _text(j['display_name']),
      headline: _text(j['headline']),
      bio: _text(j['bio']),
      country: _text(j['country']),
      location: _text(j['location']),
      timezone: _text(j['timezone']),
      contactEmail: _text(j['contact_email']),
      github: _text(j['github']),
      twitter: _text(j['twitter']),
      telegram: _text(j['telegram']),
      portfolioUrl: _text(j['portfolio_url']),
      // GET /profiles/me holds a storage key there, not a URL.
      avatarUrl:
          (_text(j['avatar_url'])?.startsWith('http') == true
              ? _text(j['avatar_url'])
              : null) ??
          (urls is Map ? _text(urls['md']) ?? _text(urls['sm']) : null),
      kycStatus: _text(j['kyc_status']),
      kycVerified: j['kyc_verified'] == true || j['kyc_status'] == 'approved',
      ratingAvg: double.tryParse('${j['rating_avg']}') ?? 0,
      ratingCount: (j['rating_count'] as num?)?.toInt() ?? 0,
      skills: [
        for (final s in j['skills'] as List? ?? const [])
          ProfileSkill.fromApi(s as Map<String, Object?>),
      ],
      createdAt: _date(j['created_at']) ?? _date(j['member_since']),
    );
  }

  String get name => displayName ?? username;
}

@freezed
abstract class ProfileSkill with _$ProfileSkill {
  const factory ProfileSkill({
    required String skillId,
    required String name,
    String? category,
    String? level,
    int? years,
    @Default('active') String status,
  }) = _ProfileSkill;

  factory ProfileSkill.fromApi(Map<String, Object?> j) => ProfileSkill(
    skillId: _text(j['skill_id']) ?? '',
    name: _text(j['name']) ?? _text(j['slug']) ?? '',
    category: _text(j['category']),
    level: _text(j['level']),
    years: (j['years'] as num?)?.toInt(),
    status: _text(j['status']) ?? 'active',
  );

  const ProfileSkill._();

  /// One entry of `PUT /profiles/me/skills`. The PUT replaces the whole set,
  /// so level and years must travel back or the server forgets them.
  Map<String, Object?> toApi() => {
    'skill_id': skillId,
    'level': ?level,
    'years': ?years,
  };

  bool get pending => status == 'pending';
}

/// One entry of `GET /skills`.
@freezed
abstract class CatalogSkill with _$CatalogSkill {
  const factory CatalogSkill({
    required String id,
    required String name,
    required String category,
  }) = _CatalogSkill;

  factory CatalogSkill.fromApi(Map<String, Object?> j) => CatalogSkill(
    id: j['id']! as String,
    name: j['name']! as String,
    category: _text(j['category']) ?? '',
  );
}

/// An amount as the server sends it: an integer string in [currency]
/// (`VND`, or `AVAX_WEI` for the Fuji demo rail).
@freezed
abstract class Money with _$Money {
  const factory Money({required String currency, required String amount}) =
      _Money;
}

@freezed
abstract class ProfileActivity with _$ProfileActivity {
  const factory ProfileActivity({
    required String id,
    required String kind,
    required String title,
    required DateTime at,
    String? txHash,
    int? chainId,
  }) = _ProfileActivity;

  factory ProfileActivity.fromApi(Map<String, Object?> j) => ProfileActivity(
    id: j['id']! as String,
    kind: _text(j['kind']) ?? '',
    title: _text(j['title']) ?? '',
    at: _date(j['at']) ?? DateTime.fromMillisecondsSinceEpoch(0),
    txHash: _text(j['tx_hash']),
    chainId: (j['chain_id'] as num?)?.toInt(),
  );
}

/// `GET /profiles/me/overview`: the owner's statistics and one activity page.
@freezed
abstract class ProfileOverview with _$ProfileOverview {
  const factory ProfileOverview({
    @Default(0) double ratingAverage,
    @Default(0) int reviewCount,
    @Default(0) int completedProjects,
    @Default(0) int nftsOwned,
    @Default(0) int linkedWallets,
    @Default(false) bool totpEnabled,
    int? reputationScore,
    @Default(<Money>[]) List<Money> earnings,
    @Default(<ProfileActivity>[]) List<ProfileActivity> activities,
    String? nextCursor,
  }) = _ProfileOverview;

  factory ProfileOverview.fromApi(Map<String, Object?> j) => ProfileOverview(
    ratingAverage: double.tryParse('${j['rating_average']}') ?? 0,
    reviewCount: (j['review_count'] as num?)?.toInt() ?? 0,
    completedProjects: (j['completed_projects'] as num?)?.toInt() ?? 0,
    nftsOwned: (j['nfts_owned'] as num?)?.toInt() ?? 0,
    linkedWallets: (j['linked_wallets'] as num?)?.toInt() ?? 0,
    totpEnabled: j['totp_enabled'] == true,
    reputationScore: (j['reputation_score'] as num?)?.toInt(),
    earnings: [
      for (final m in j['earnings'] as List? ?? const [])
        Money(
          currency: (m as Map)['currency'] as String,
          amount: m['amount'] as String,
        ),
    ],
    activities: [
      for (final a in j['activities'] as List? ?? const [])
        ProfileActivity.fromApi(a as Map<String, Object?>),
    ],
    nextCursor: _text(j['next_cursor']),
  );
}

enum PortfolioKind {
  nftOwned('nft_owned'),
  assetSold('asset_sold'),
  assetListed('asset_listed');

  const PortfolioKind(this.api);
  final String api;

  static PortfolioKind? of(Object? api) =>
      values.where((k) => k.api == api).firstOrNull;
}

@freezed
abstract class PortfolioItem with _$PortfolioItem {
  const factory PortfolioItem({
    required String id,
    required PortfolioKind kind,
    @Default('') String title,

    /// An `https` URL, or a bundled sample image name in the demo.
    String? thumbnailUrl,
    String? assetId,
    String? tokenId,
    String? txHash,
    int? chainId,
    DateTime? occurredAt,
  }) = _PortfolioItem;

  factory PortfolioItem.fromApi(Map<String, Object?> j) => PortfolioItem(
    id: j['id']! as String,
    kind: PortfolioKind.of(j['kind']) ?? PortfolioKind.nftOwned,
    title: _text(j['title']) ?? '',
    thumbnailUrl: _text(j['thumbnail_url']),
    assetId: _text(j['asset_id']),
    tokenId: _text(j['token_id']),
    txHash: _text(j['tx_hash']),
    chainId: (j['chain_id'] as num?)?.toInt(),
    occurredAt: _date(j['occurred_at']),
  );
}

@freezed
abstract class PortfolioPage with _$PortfolioPage {
  const factory PortfolioPage({
    @Default(<PortfolioItem>[]) List<PortfolioItem> items,
    @Default(<PortfolioKind, int>{}) Map<PortfolioKind, int> counts,
  }) = _PortfolioPage;

  factory PortfolioPage.fromApi(Map<String, Object?> j) => PortfolioPage(
    items: [
      for (final i in j['items'] as List? ?? const [])
        PortfolioItem.fromApi(i as Map<String, Object?>),
    ],
    counts: {
      for (final e in (j['counts'] as Map? ?? const {}).entries)
        if (PortfolioKind.of(e.key) case final kind?)
          kind: (e.value as num).toInt(),
    },
  );
}

/// A review someone received (`GET /profiles/:username/reviews`).
@freezed
abstract class ProfileReview with _$ProfileReview {
  const ProfileReview._();

  const factory ProfileReview({
    required String id,
    required int rating,
    required DateTime createdAt,
    String? comment,

    /// `buyer` or `seller`: the side the reviewer took in the order.
    String? roleOfReviewer,
    String? reviewerUsername,
    String? reviewerDisplayName,
  }) = _ProfileReview;

  factory ProfileReview.fromApi(Map<String, Object?> j) => ProfileReview(
    id: j['id']! as String,
    rating: (j['rating'] as num).toInt(),
    createdAt: _date(j['created_at']) ?? DateTime.fromMillisecondsSinceEpoch(0),
    comment: _text(j['comment']),
    roleOfReviewer: _text(j['role_of_reviewer']),
    reviewerUsername: _text(j['reviewer_username']),
    reviewerDisplayName: _text(j['reviewer_display_name']),
  );

  String get reviewerName => reviewerDisplayName ?? reviewerUsername ?? '';
}

/// A completed order the signed-in user may review
/// (`GET /profiles/me/review-eligibility`).
@freezed
abstract class ReviewEligibility with _$ReviewEligibility {
  const ReviewEligibility._();

  const factory ReviewEligibility({
    required String escrowId,
    required String buyerId,
    required String sellerId,
    required DateTime completedAt,
    required DateTime reviewDeadline,
    @Default(false) bool buyerReviewed,
    @Default(false) bool sellerReviewed,
    Money? amount,
  }) = _ReviewEligibility;

  factory ReviewEligibility.fromApi(Map<String, Object?> j) {
    final amount = _text(j['amount']);
    return ReviewEligibility(
      escrowId: j['escrow_id']! as String,
      buyerId: j['buyer_id']! as String,
      sellerId: j['seller_id']! as String,
      completedAt: _date(j['completed_at'])!,
      reviewDeadline: _date(j['review_deadline'])!,
      buyerReviewed: j['buyer_reviewed'] == true,
      sellerReviewed: j['seller_reviewed'] == true,
      amount: amount == null
          ? null
          : Money(currency: _text(j['currency']) ?? 'VND', amount: amount),
    );
  }

  /// Whether [accountId]'s side of the order has already been reviewed.
  bool reviewedBy(String accountId) =>
      accountId == buyerId ? buyerReviewed : sellerReviewed;
}

String? _text(Object? raw) => raw is String && raw.isNotEmpty ? raw : null;

DateTime? _date(Object? raw) =>
    raw is String && raw.isNotEmpty ? DateTime.tryParse(raw) : null;
