import 'package:freezed_annotation/freezed_annotation.dart';

part 'me.freezed.dart';

/// The platform terms users must accept (user-service `PlatformTermsVersion`).
const platformTermsVersion = '2026-11';

/// The signed-in account, read from GET `/me` like web `loadMe`.
@freezed
abstract class Me with _$Me {
  const factory Me({
    required String accountId,
    required String email,
    required String displayName,
    String? username,
    String? avatarUrl,
    @Default(<String>[]) List<String> roles,
    @Default(<LinkedWallet>[]) List<LinkedWallet> wallets,
    DateTime? createdAt,
    DateTime? onboardingCompletedAt,
    String? termsAcceptedVersion,

    /// The server reports `terms_accepted_version` (empty until accepted).
    /// A server without it cannot record an acceptance, so nothing is gated.
    @Default(true) bool termsSupported,
    @Default(<String>[]) List<String> toursSeen,
  }) = _Me;

  factory Me.fromApi(Map<String, Object?> data) {
    final account = data['account']! as Map<String, Object?>;
    final email = account['email'] as String? ?? '';
    final username = account['username'] as String?;
    return Me(
      accountId: account['id']! as String,
      email: email,
      displayName: [
        account['display_name'] as String?,
        username,
        email.split('@').first,
      ].firstWhere((v) => v != null && v.isNotEmpty, orElse: () => '')!,
      username: username,
      avatarUrl: account['avatar_url'] as String?,
      roles: [
        for (final role in data['roles'] as List? ?? const [])
          role is Map ? role['code'] as String : role as String,
      ],
      wallets: [
        for (final wallet in data['wallets'] as List? ?? const [])
          LinkedWallet.fromApi(wallet as Map<String, Object?>),
      ],
      createdAt: _date(account['created_at']),
      onboardingCompletedAt: _date(account['onboarding_completed_at']),
      termsAcceptedVersion: account['terms_accepted_version'] as String?,
      termsSupported: account.containsKey('terms_accepted_version'),
      toursSeen: [
        for (final id in account['tours_seen'] as List? ?? const []) '$id',
      ],
    );
  }
}

@freezed
abstract class LinkedWallet with _$LinkedWallet {
  const factory LinkedWallet({
    required String id,

    /// Lowercase, as web compares addresses.
    required String address,
    String? type,
    @Default(false) bool primary,
    DateTime? linkedAt,
  }) = _LinkedWallet;

  factory LinkedWallet.fromApi(Map<String, Object?> data) => LinkedWallet(
    id: data['id']! as String,
    address: (data['wallet_address']! as String).toLowerCase(),
    type: data['wallet_type'] as String?,
    primary: data['is_primary'] == true,
    linkedAt: _date(data['created_at']),
  );
}

DateTime? _date(Object? raw) =>
    raw is String && raw.isNotEmpty ? DateTime.tryParse(raw) : null;
