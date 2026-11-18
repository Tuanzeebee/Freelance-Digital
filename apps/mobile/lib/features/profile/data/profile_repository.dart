import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import 'profile_models.dart';

/// Profiles, skills and reviews (user-service). [ApiProfileRepository] talks
/// to the Gateway; the demo build uses `PreviewProfileRepository`.
abstract interface class ProfileRepository {
  Future<Profile> me();
  Future<Profile> public(String username);

  /// PATCH `/profiles/me` with only the changed keys; '' clears a field.
  Future<Profile> update(Map<String, String> changes);

  /// Returns the new avatar URL.
  Future<String?> uploadAvatar(List<int> bytes, String filename);
  Future<bool> usernameAvailable(String username);
  Future<List<CatalogSkill>> catalog();

  /// Replaces the whole skill set.
  Future<void> setSkills(List<ProfileSkill> skills);

  /// Adds a skill missing from the catalog; it stays pending until reviewed.
  /// A name that already exists returns that skill.
  Future<ProfileSkill> proposeSkill(String name, String category);
  Future<ProfileOverview> overview({String? cursor});
  Future<PortfolioPage> portfolio(
    String username, {
    PortfolioKind? kind,
    int offset = 0,
  });
  Future<List<ProfileReview>> reviews(String username, {int offset = 0});
  Future<List<ReviewEligibility>> eligibility();
  Future<void> createReview(String escrowId, int rating, String comment);
}

const pageSize = 20;

class ApiProfileRepository implements ProfileRepository {
  const ApiProfileRepository(this._api);
  final ApiClient _api;

  static Map<String, Object?> _map(Object? data) =>
      data! as Map<String, Object?>;

  @override
  Future<Profile> me() async {
    var hasAvatar = false;
    final own = await _api.get(
      '/profiles/me',
      decode: (d) {
        final m = _map(d);
        hasAvatar = (m['avatar_url'] as String? ?? '').isNotEmpty;
        return Profile.fromApi(m);
      },
    );
    if (!hasAvatar || own.avatarUrl != null) return own;
    // The owner's view has only the storage key; the public view has URLs.
    return own.copyWith(avatarUrl: (await public(own.username)).avatarUrl);
  }

  @override
  Future<Profile> public(String username) => _api.get(
    '/profiles/${Uri.encodeComponent(username)}',
    decode: (d) => Profile.fromApi(_map(d)),
  );

  @override
  Future<Profile> update(Map<String, String> changes) => _api.patch(
    '/profiles/me',
    body: changes,
    decode: (d) => Profile.fromApi(_map(d)),
  );

  @override
  Future<String?> uploadAvatar(List<int> bytes, String filename) => _api.upload(
    '/profiles/me/avatar',
    () => FormData.fromMap({
      'file': MultipartFile.fromBytes(bytes, filename: filename),
    }),
    decode: (d) {
      final urls = _map(d)['avatar_urls'];
      return urls is Map ? (urls['md'] ?? urls['sm']) as String? : null;
    },
  );

  @override
  Future<bool> usernameAvailable(String username) => _api.get(
    '/username-available',
    query: {'u': username},
    decode: (d) => _map(d)['available'] == true,
  );

  @override
  Future<List<CatalogSkill>> catalog() => _api.get(
    '/skills',
    decode: (d) => [
      for (final s in d! as List)
        CatalogSkill.fromApi(s as Map<String, Object?>),
    ],
  );

  @override
  Future<ProfileSkill> proposeSkill(String name, String category) => _api.post(
    '/profiles/me/skills/proposals',
    body: {'name': name, 'category': category},
    decode: (d) {
      final m = _map(d);
      return ProfileSkill(
        skillId: '${m['id']}',
        name: '${m['name']}',
        category: m['category'] as String?,
        status: m['status'] == 'pending' ? 'pending' : 'active',
      );
    },
  );

  @override
  Future<void> setSkills(List<ProfileSkill> skills) => _api.put(
    '/profiles/me/skills',
    body: {
      'skills': [for (final skill in skills) skill.toApi()],
    },
    decode: (_) {},
  );

  @override
  Future<ProfileOverview> overview({String? cursor}) => _api.get(
    '/profiles/me/overview',
    query: cursor == null ? null : {'cursor': cursor},
    decode: (d) => ProfileOverview.fromApi(_map(d)),
  );

  @override
  Future<PortfolioPage> portfolio(
    String username, {
    PortfolioKind? kind,
    int offset = 0,
  }) => _api.get(
    '/profiles/${Uri.encodeComponent(username)}/portfolio',
    query: {'kind': ?kind?.api, 'limit': pageSize, 'offset': offset},
    decode: (d) => PortfolioPage.fromApi(_map(d)),
  );

  @override
  Future<List<ProfileReview>> reviews(String username, {int offset = 0}) =>
      _api.get(
        '/profiles/${Uri.encodeComponent(username)}/reviews',
        query: {'limit': pageSize, 'offset': offset},
        decode: (d) => [
          for (final r in _map(d)['reviews'] as List? ?? const [])
            ProfileReview.fromApi(r as Map<String, Object?>),
        ],
      );

  @override
  Future<List<ReviewEligibility>> eligibility() => _api.get(
    '/profiles/me/review-eligibility',
    decode: (d) => [
      for (final e in _map(d)['eligible'] as List? ?? const [])
        ReviewEligibility.fromApi(e as Map<String, Object?>),
    ],
  );

  @override
  Future<void> createReview(String escrowId, int rating, String comment) =>
      _api.post(
        '/reviews',
        body: {'escrow_id': escrowId, 'rating': rating, 'comment': comment},
        decode: (_) {},
      );
}
