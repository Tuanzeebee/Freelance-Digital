import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../core/providers/core_providers.dart';

part 'open_file.g.dart';

/// Saves a downloaded file in the app's cache and opens it with the
/// phone's default app. Returns false when no app can open it.
typedef OpenBytes = Future<bool> Function(String filename, Uint8List bytes);

@Riverpod(keepAlive: true)
OpenBytes openBytes(Ref ref) => (filename, bytes) async {
  final dir = await getTemporaryDirectory();
  // The server's filename, minus anything that could leave the folder.
  final safe = filename.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
  final file = File('${dir.path}/$safe');
  await file.writeAsBytes(bytes, flush: true);
  final result = await OpenFilex.open(file.path);
  return result.type == ResultType.done;
};

/// Downloads a presigned URL into the app's cache, then opens the file.
typedef OpenDownload = Future<bool> Function(Uri url, String filename);

@Riverpod(keepAlive: true)
OpenDownload openDownload(Ref ref) => (url, filename) async {
  final dir = await getTemporaryDirectory();
  final safe = filename.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
  final path = '${dir.path}/$safe';
  await ref.read(apiClientProvider).downloadExternal(url.toString(), path);
  final result = await OpenFilex.open(path);
  return result.type == ResultType.done;
};

typedef PickedFile = ({String name, Uint8List bytes});

/// The system file picker; empty when the user backs out.
typedef PickFiles =
    Future<List<PickedFile>> Function({List<String>? extensions});

@Riverpod(keepAlive: true)
PickFiles pickFiles(Ref ref) => ({extensions}) async {
  final files = await FilePicker.pickFiles(
    type: extensions == null ? FileType.any : FileType.custom,
    allowedExtensions: extensions,
  );
  return [
    for (final f in files) (name: f.name, bytes: await f.xFile.readAsBytes()),
  ];
};
