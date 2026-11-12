/// Where [ApiClient] gets the access token and asks for a new one.
abstract interface class SessionTokens {
  /// The in-memory access token, or null when signed out.
  String? get accessToken;

  /// Rotates the session. Returns the new access token, or null when the
  /// session is over (the caller then reports 401).
  Future<String?> refresh();
}
