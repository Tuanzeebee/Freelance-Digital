import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app.dart';

void main() {
  // Bundled fonts are OFL-licensed; the licence ships with them and shows
  // on the Flutter licences page.
  LicenseRegistry.addLicense(() async* {
    for (final font in ['inter', 'plusjakartasans', 'jetbrainsmono']) {
      yield LicenseEntryWithLineBreaks(
          [font], await rootBundle.loadString('assets/fonts/OFL-$font.txt'));
    }
  });
  runApp(const ProvaApp());
}
