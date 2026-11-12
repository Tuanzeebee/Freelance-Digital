import 'package:flutter/foundation.dart';

/// Shared by the preview routes for the lifetime of the app router.
class AccountSettingsPreview {
  bool totpCompleted = false;
  bool kycSubmitted = false;
  bool biometricEnabled = true;
  final illustratedHome = ValueNotifier(true);
}
