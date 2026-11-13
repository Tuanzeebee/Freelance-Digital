import 'dart:typed_data';

import 'package:crypto/crypto.dart';

import 'api_client.dart';
import 'api_exception.dart';

/// The scan slot can be busy: `complete` is retried after these waits.
const scanRetry = [
  Duration(seconds: 2),
  Duration(seconds: 4),
  Duration(seconds: 8),
];

/// job-service's file upload (web `uploadFile`): declare size + sha256 at
/// [base], PUT the bytes to the presigned URL, then complete, retrying while
/// the scanner is busy. [entity] names the declared row in the answer
/// (`attachment`, or `evidence` for a dispute). [decode] reads the
/// completed file.
Future<T> declaredUpload<T>(
  ApiClient api,
  String base,
  String filename,
  Uint8List bytes, {
  Map<String, Object?> extra = const {},
  String entity = 'attachment',
  required Decode<T> decode,
  Future<void> Function(Duration) sleep = Future.delayed,
}) async {
  final plan = await api.post(
    base,
    body: {
      'filename': filename,
      'size': bytes.length,
      'sha256': sha256.convert(bytes).toString(),
      ...extra,
    },
    decode: (d) {
      final m = (d! as Map).cast<String, Object?>();
      return (
        id: ((m[entity]! as Map)['id'])! as String,
        url: m['upload_url']! as String,
      );
    },
  );
  await api.putExternal(plan.url, bytes);
  for (var attempt = 0; ; attempt++) {
    try {
      return await api.post(
        '$base/${Uri.encodeComponent(plan.id)}/complete',
        decode: decode,
      );
    } on ApiException catch (e) {
      if (e.code != 'SCAN_UNAVAILABLE' || attempt >= scanRetry.length) {
        rethrow;
      }
      await sleep(scanRetry[attempt]);
    }
  }
}
