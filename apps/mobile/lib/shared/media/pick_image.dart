import 'package:image_picker/image_picker.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'pick_image.g.dart';

typedef PickedImage = ({List<int> bytes, String name});

/// Opens the gallery or camera; null when the user backs out.
typedef PickImage =
    Future<PickedImage?> Function(ImageSource source, {CameraDevice camera});

/// Photos are downscaled on the device so a request stays under the
/// Gateway's 4 MB (web `prepareKycImage` uses the same 2000 px / 85 %).
@Riverpod(keepAlive: true)
PickImage pickImage(Ref ref) => (source, {camera = CameraDevice.rear}) async {
  final file = await ImagePicker().pickImage(
    source: source,
    maxWidth: 2000,
    maxHeight: 2000,
    imageQuality: 85,
    preferredCameraDevice: camera,
  );
  if (file == null) return null;
  return (bytes: await file.readAsBytes(), name: file.name);
};
