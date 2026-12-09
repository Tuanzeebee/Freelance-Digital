import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers/core_providers.dart';
import '../../../core/config/app_prefs.dart';

/// What a report points at (`target_kind` on `POST /chat/reports`).
enum ReportKind { user, message, job }

List<(String, String)> get reportReasons => [
  ('harassment', tr('Quấy rối hoặc đe doạ', 'Harassment or threats')),
  ('spam', 'Spam'),
  ('fraud', tr('Lừa đảo', 'Scam')),
  ('illegal', tr('Nội dung bất hợp pháp', 'Illegal content')),
  ('sexual', tr('Nội dung khiêu dâm', 'Sexual content')),
  ('other', tr('Khác', 'Other')),
];

const reportNoteMax = 1000;

typedef BlockedUser = ({String id, String name, String username});

/// Blocking and reporting (ADR-055).
abstract interface class SafetyRepository {
  /// [name] is only kept by the preview, which has no server to ask.
  Future<void> block(String accountId, {String name});
  Future<void> unblock(String accountId);
  Future<List<BlockedUser>> blocks();
  Future<void> report({
    required ReportKind kind,
    required String targetId,
    required String reason,
    String note,
  });
}

class ApiSafetyRepository implements SafetyRepository {
  const ApiSafetyRepository(this._api);
  final ApiClient _api;

  String _path(String id) => '/chat/blocks/${Uri.encodeComponent(id)}';

  @override
  Future<void> block(String accountId, {String name = ''}) =>
      _api.put(_path(accountId), decode: (_) {});

  @override
  Future<void> unblock(String accountId) =>
      _api.delete(_path(accountId), decode: (_) {});

  @override
  Future<List<BlockedUser>> blocks() => _api.get(
    '/chat/blocks',
    decode: (d) => [
      for (final row in (d as List?) ?? const [])
        if (row case {'user': final Map<Object?, Object?> u})
          _person(u.cast<String, Object?>()),
    ],
  );

  BlockedUser _person(Map<String, Object?> u) {
    final username = '${u['username'] ?? ''}';
    final name = '${u['name'] ?? ''}';
    return (
      id: '${u['id'] ?? ''}',
      name: name.isNotEmpty
          ? name
          : username.isNotEmpty
          ? username
          : tr('Người dùng Prova', 'Prova user'),
      username: username,
    );
  }

  @override
  Future<void> report({
    required ReportKind kind,
    required String targetId,
    required String reason,
    String note = '',
  }) => _api.post(
    '/chat/reports',
    body: {
      'target_kind': kind.name,
      'target_id': targetId,
      'reason': reason,
      'note': note.trim(),
    },
    decode: (_) {},
  );
}

class PreviewSafetyRepository implements SafetyRepository {
  final _blocked = <BlockedUser>[];

  @override
  Future<void> block(String accountId, {String name = ''}) async {
    await unblock(accountId);
    _blocked.add((id: accountId, name: name, username: ''));
  }

  @override
  Future<void> unblock(String accountId) async =>
      _blocked.removeWhere((u) => u.id == accountId);

  @override
  Future<List<BlockedUser>> blocks() async => List.of(_blocked);

  @override
  Future<void> report({
    required ReportKind kind,
    required String targetId,
    required String reason,
    String note = '',
  }) async {}
}

final safetyRepositoryProvider = Provider<SafetyRepository>(
  (ref) => ref.watch(appConfigProvider).apiConfigured
      ? ApiSafetyRepository(ref.watch(apiClientProvider))
      : PreviewSafetyRepository(),
);

final blockedUsersProvider = FutureProvider.autoDispose<List<BlockedUser>>(
  (ref) => ref.watch(safetyRepositoryProvider).blocks(),
);
