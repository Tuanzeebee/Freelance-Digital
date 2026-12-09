import '../../../core/config/app_prefs.dart';

class AuthFailure implements Exception {
  const AuthFailure(this.message, {this.code = '', this.status});
  final String message, code;
  final int? status;

  /// The user closed a sign-in sheet: not an error to show.
  static const cancelled = AuthFailure('', code: 'CANCELLED');
  bool get isCancelled => code == cancelled.code;

  /// The request got no answer: says nothing about the saved session.
  static const networkCode = 'NETWORK';
  bool get isNetwork => code == networkCode;
}

/// Display metadata only. No access token, refresh token, OTP or biometric data.
class SavedAccount {
  const SavedAccount({
    required this.id,
    required this.email,
    required this.displayName,
    required this.endpoint,
    required this.refreshExpiresAt,
    this.method = '',
  });
  final String id, email, displayName, endpoint;
  final DateTime refreshExpiresAt;

  /// How this account signed in: `email`, `google`, `wallet`, or '' when
  /// it was saved before this was recorded. Quick login offers the same way.
  final String method;

  factory SavedAccount.fromJson(Map<String, dynamic> json) => SavedAccount(
    id: json['id'] as String,
    email: json['email'] as String,
    displayName: json['display_name'] as String,
    endpoint: json['endpoint'] as String,
    refreshExpiresAt: DateTime.parse(json['refresh_expires_at'] as String),
    method: json['method'] as String? ?? '',
  );

  Map<String, dynamic> toJson() => {
    'method': method,
    'id': id,
    'email': email,
    'display_name': displayName,
    'endpoint': endpoint,
    'refresh_expires_at': refreshExpiresAt.toUtc().toIso8601String(),
  };

  /// Privy accounts carry no email (ADR-010 §3.2): the one known from the
  /// sign-in is kept so quick login can send its code.
  /// The sign-in [method] is kept the same way.
  SavedAccount orEmail(String? known, {String? method}) => SavedAccount(
    id: id,
    email: email.isNotEmpty || known == null ? email : known,
    displayName: displayName,
    endpoint: endpoint,
    refreshExpiresAt: refreshExpiresAt,
    method: method ?? this.method,
  );

  String get maskedEmail {
    final parts = email.split('@');
    if (parts.length != 2 || parts.first.isEmpty) {
      return tr('Email đã lưu', 'Saved email');
    }
    return '${parts.first.substring(0, 1)}•••@${parts.last}';
  }
}

/// A server-issued session. Access tokens stay in memory.
class AuthSession {
  const AuthSession({
    required this.account,
    required this.accessToken,
    required this.refreshToken,
    required this.accessExpiresAt,
  });
  final SavedAccount account;
  final String accessToken, refreshToken;
  final DateTime accessExpiresAt;

  AuthSession orEmail(String? known, {String? method}) => AuthSession(
    account: account.orEmail(known, method: method),
    accessToken: accessToken,
    refreshToken: refreshToken,
    accessExpiresAt: accessExpiresAt,
  );

  factory AuthSession.fromJson(Map<String, dynamic> json, String endpoint) {
    final account = json['account'] as Map<String, dynamic>;
    final email = account['email'] as String;
    final name = (account['display_name'] as String?)?.trim();
    final result = AuthSession(
      account: SavedAccount(
        id: account['id'] as String,
        email: email,
        displayName: name?.isNotEmpty == true ? name! : email.split('@').first,
        endpoint: endpoint,
        refreshExpiresAt: DateTime.parse(json['refresh_expires_at'] as String),
      ),
      accessToken: json['access_token'] as String,
      refreshToken: json['refresh_token'] as String,
      accessExpiresAt: DateTime.parse(json['access_expires_at'] as String),
    );
    if (result.account.id.isEmpty ||
        result.accessToken.isEmpty ||
        result.refreshToken.isEmpty) {
      throw const FormatException('Incomplete session');
    }
    return result;
  }
}
