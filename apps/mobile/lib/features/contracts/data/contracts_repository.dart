import 'dart:typed_data';

import '../../../core/network/api_client.dart';
import '../../../core/network/declared_upload.dart';
import 'board_models.dart';
import 'contract_models.dart';

/// Contracts, progress, deliveries and termination (job-service), as web
/// `lib/contracts.ts` + `lib/deliveries.ts`. Every write returns the
/// contract as it now is.
abstract interface class ContractsRepository {
  Future<List<ContractListItem>> mine(PartyRole role);
  Future<ContractView> get(String id);

  /// The client creates a draft from a proposal; returns its id.
  Future<String> create(String jobId, String proposalId);
  Future<ContractView> update(String id, ContractTermsInput terms);
  Future<ContractView> setParty(
    String id,
    String legalName,
    String address, {
    List<BackgroundItem> background,
  });
  Future<ContractView> send(String id);

  /// [version] and [hash] are the ones on screen: a newer version is 409
  /// CONTRACT_CHANGED.
  Future<ContractView> sign(String id, int version, String hash);
  Future<ContractView> decline(String id, String reason);
  Future<ContractView> cancel(String id, String reason);
  Future<ContractView> terminate(String id, String code, String explanation);
  Future<ContractView> respond(String id, String text);
  Future<ContractView> startPlan(String id, String date, String note);
  Future<ContractView> progress(
    String id,
    String note, {
    String? expectedDate,
    List<String> links,
  });

  Future<DeliveryFile> uploadDeliveryFile(
    String id,
    int seq,
    String filename,
    Uint8List bytes,
  );
  Future<void> removeDeliveryFile(String id, int seq, String fileId);
  Future<Uint8List> deliveryFileBytes(String id, int seq, String fileId);
  Future<ContractView> deliver(
    String id,
    int seq,
    String note,
    List<String> links,
    List<String> fileIds,
  );
  Future<ContractView> accept(String id, String deliveryId);
  Future<ContractView> requestRevision(
    String id,
    String deliveryId,
    String reason,
  );

  Future<BoardView> board(String id);
  Future<BoardView> createBoard(String id, String template);
  Future<BoardView> addCard(String id, String columnId, String title);

  /// Moves a card to the end of [columnId].
  Future<BoardView> moveCard(String id, String cardId, String columnId);
  Future<BoardView> archiveCard(String id, String cardId);
}

BoardView _board(Object? d) =>
    BoardView.fromApi((d! as Map).cast<String, Object?>());

String _id(String v) => Uri.encodeComponent(v);
ContractView _view(Object? d) =>
    ContractView.fromApi((d! as Map).cast<String, Object?>());

class ApiContractsRepository implements ContractsRepository {
  ApiContractsRepository(this._api, {this.sleep = Future.delayed});
  final ApiClient _api;
  final Future<void> Function(Duration) sleep;

  String _c(String id) => '/contracts/${_id(id)}';
  String _files(String id, int seq) => '${_c(id)}/milestones/$seq/files';

  @override
  Future<List<ContractListItem>> mine(PartyRole role) => _api.get(
    '/me/contracts',
    query: {'role': role.name},
    decode: (d) => [
      for (final m in ((d! as Map)['items'] as List?) ?? const [])
        ContractListItem.fromApi((m as Map).cast()),
    ],
  );

  @override
  Future<ContractView> get(String id) => _api.get(_c(id), decode: _view);

  @override
  Future<String> create(String jobId, String proposalId) => _api.post(
    '/jobs/${_id(jobId)}/contracts',
    body: {'proposal_id': proposalId},
    decode: (d) => _view(d).contract.id,
  );

  @override
  Future<ContractView> update(String id, ContractTermsInput terms) =>
      _api.put(_c(id), body: terms.toInput(), decode: _view);

  @override
  Future<ContractView> setParty(
    String id,
    String legalName,
    String address, {
    List<BackgroundItem> background = const [],
  }) => _api.put(
    '${_c(id)}/party',
    body: {
      'legal_name': legalName.trim(),
      'address': address.trim(),
      if (background.isNotEmpty)
        'background': [
          for (final b in background)
            {'name': b.name, 'license_or_owner': b.licenseOrOwner},
        ],
    },
    decode: _view,
  );

  @override
  Future<ContractView> send(String id) =>
      _api.post('${_c(id)}/send', decode: _view);

  @override
  Future<ContractView> sign(String id, int version, String hash) => _api.post(
    '${_c(id)}/sign',
    body: {'version': version, 'contract_hash': hash},
    decode: _view,
  );

  @override
  Future<ContractView> decline(String id, String reason) => _api.post(
    '${_c(id)}/decline',
    body: {'reason': reason.trim()},
    decode: _view,
  );

  @override
  Future<ContractView> cancel(String id, String reason) => _api.post(
    '${_c(id)}/cancel',
    body: {'reason': reason.trim()},
    decode: _view,
  );

  @override
  Future<ContractView> terminate(String id, String code, String explanation) =>
      _api.post(
        '${_c(id)}/terminate',
        body: {'reason_code': code, 'explanation': explanation.trim()},
        decode: _view,
      );

  @override
  Future<ContractView> respond(String id, String text) => _api.post(
    '${_c(id)}/termination-response',
    body: {'text': text.trim()},
    decode: _view,
  );

  @override
  Future<ContractView> startPlan(String id, String date, String note) =>
      _api.post(
        '${_c(id)}/start-plan',
        body: {'start_date': date, 'note': note.trim()},
        decode: _view,
      );

  @override
  Future<ContractView> progress(
    String id,
    String note, {
    String? expectedDate,
    List<String> links = const [],
  }) => _api.post(
    '${_c(id)}/progress',
    body: {
      'note': note.trim(),
      'expected_date': ?expectedDate,
      if (links.isNotEmpty) 'links': links,
    },
    decode: _view,
  );

  @override
  Future<DeliveryFile> uploadDeliveryFile(
    String id,
    int seq,
    String filename,
    Uint8List bytes,
  ) => declaredUpload(
    _api,
    _files(id, seq),
    filename,
    bytes,
    decode: (d) => DeliveryFile.fromApi((d! as Map).cast()),
    sleep: sleep,
  );

  @override
  Future<void> removeDeliveryFile(String id, int seq, String fileId) =>
      _api.delete('${_files(id, seq)}/${_id(fileId)}', decode: (_) {});

  @override
  Future<Uint8List> deliveryFileBytes(String id, int seq, String fileId) =>
      _api.bytes('${_files(id, seq)}/${_id(fileId)}/content');

  @override
  Future<ContractView> deliver(
    String id,
    int seq,
    String note,
    List<String> links,
    List<String> fileIds,
  ) => _api.post(
    '${_c(id)}/milestones/$seq/deliveries',
    body: {
      'note': note.trim(),
      'links': [for (final l in links) l.trim()],
      'file_ids': fileIds,
    },
    decode: _view,
  );

  @override
  Future<ContractView> accept(String id, String deliveryId) => _api.post(
    '${_c(id)}/deliveries/${_id(deliveryId)}/accept',
    decode: _view,
  );

  @override
  Future<ContractView> requestRevision(
    String id,
    String deliveryId,
    String reason,
  ) => _api.post(
    '${_c(id)}/deliveries/${_id(deliveryId)}/request-revision',
    body: {'reason': reason.trim()},
    decode: _view,
  );

  @override
  Future<BoardView> board(String id) =>
      _api.get('${_c(id)}/board', decode: _board);

  @override
  Future<BoardView> createBoard(String id, String template) => _api.post(
    '${_c(id)}/board',
    body: {'template': template, 'lang': 'VN'},
    decode: _board,
  );

  @override
  Future<BoardView> addCard(String id, String columnId, String title) =>
      _api.post(
        '${_c(id)}/board/cards',
        body: {'column_id': columnId, 'title': title.trim()},
        decode: _board,
      );

  @override
  Future<BoardView> moveCard(String id, String cardId, String columnId) =>
      _api.post(
        '${_c(id)}/board/cards/${_id(cardId)}/move',
        // The server clamps the position to the column's end.
        body: {'column_id': columnId, 'position': 1 << 20},
        decode: _board,
      );

  @override
  Future<BoardView> archiveCard(String id, String cardId) =>
      _api.post('${_c(id)}/board/cards/${_id(cardId)}/archive', decode: _board);
}
