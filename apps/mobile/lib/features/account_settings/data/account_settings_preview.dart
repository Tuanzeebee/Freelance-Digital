import 'package:flutter/foundation.dart';

enum ReviewRole {
  freelancer('Freelancer', 'Nguyễn Minh Anh', 'avatar-freelancer'),
  client('Client', 'Trần Quốc Bảo', 'avatar-client');

  const ReviewRole(this.label, this.displayName, this.avatar);

  final String label, displayName, avatar;

  ReviewRole get partner => this == freelancer ? client : freelancer;
}

typedef PreviewRating = ({int stars, String comment});

/// Shared by the preview routes for the lifetime of the app router.
class AccountSettingsPreview {
  bool totpCompleted = false;
  bool kycSubmitted = false;
  final reviews = <ReviewRole, PreviewRating>{};
  bool biometricEnabled = true;
  final illustratedHome = ValueNotifier(true);
}
