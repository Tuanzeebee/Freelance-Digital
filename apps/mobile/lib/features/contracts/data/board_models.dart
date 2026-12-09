import '../../../core/config/app_prefs.dart';
// The task board of a signed contract (job-service ADR-018, web
// `lib/boards.ts`): only the freelancer writes; the client reads.

Map<String, Object?> _map(Object? v) =>
    v is Map ? v.cast<String, Object?>() : const {};
List<Map<String, Object?>> _list(Object? v) => [
  for (final m in v is List ? v : const []) _map(m),
];
String _s(Object? v) => v is String ? v : '';
int _i(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;

Map<String, String> get boardTemplates => {
  'code': tr('Lập trình', 'Programming'),
  'uiux': tr('Thiết kế UI/UX', 'UI/UX design'),
  'assets': tr('Tài sản số', 'Digital assets'),
};

class BoardCard {
  const BoardCard({
    required this.id,
    required this.columnId,
    required this.title,
    this.dueDate,
    this.labels = const [],
    this.checklistDone = 0,
    this.checklistTotal = 0,
  });

  factory BoardCard.fromApi(Map<String, Object?> j) {
    final checklist = _list(j['checklist']);
    return BoardCard(
      id: _s(j['id']),
      columnId: _s(j['column_id']),
      title: _s(j['title']),
      dueDate: j['due_date'] is String ? j['due_date']! as String : null,
      labels: [for (final l in j['labels'] as List? ?? const []) '$l'],
      checklistDone: checklist.where((c) => c['done'] == true).length,
      checklistTotal: checklist.length,
    );
  }

  final String id, columnId, title;

  /// YYYY-MM-DD.
  final String? dueDate;
  final List<String> labels;
  final int checklistDone, checklistTotal;
}

class BoardColumn {
  const BoardColumn({
    required this.id,
    required this.name,
    this.isDone = false,
    this.cards = const [],
  });

  factory BoardColumn.fromApi(Map<String, Object?> j) => BoardColumn(
    id: _s(j['id']),
    name: _s(j['name']),
    isDone: j['is_done'] == true,
    cards: [for (final c in _list(j['cards'])) BoardCard.fromApi(c)],
  );

  final String id, name;
  final bool isDone;
  final List<BoardCard> cards;
}

class BoardView {
  const BoardView({
    this.exists = false,
    this.columns = const [],
    this.percent = 0,
    this.overdue = 0,
    this.locked = false,
    this.writer = false,
    this.suggestedTemplate = 'code',
  });

  factory BoardView.fromApi(Map<String, Object?> j) {
    final summary = _map(j['summary']);
    return BoardView(
      exists: j['board'] is Map,
      columns: [for (final c in _list(j['columns'])) BoardColumn.fromApi(c)],
      percent: _i(summary['percent']),
      overdue: _list(summary['overdue']).length,
      locked: j['locked'] == true,
      writer: j['my_role'] == 'freelancer',
      suggestedTemplate: _s(j['suggested_template']).isEmpty
          ? 'code'
          : _s(j['suggested_template']),
    );
  }

  /// False until the freelancer creates the board.
  final bool exists;
  final List<BoardColumn> columns;
  final int percent, overdue;

  /// The contract is cancelled or terminated: read-only for both.
  final bool locked;

  /// The freelancer of the contract (the only one who writes).
  final bool writer;
  final String suggestedTemplate;

  bool get canWrite => writer && !locked;
}
