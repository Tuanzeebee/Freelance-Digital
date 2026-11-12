import 'package:flutter/foundation.dart';

/// Shared by the preview routes for the lifetime of the app router.
class AccountSettingsPreview {
  bool kycSubmitted = false;
  bool biometricEnabled = true;
  final illustratedHome = ValueNotifier(true);
}
