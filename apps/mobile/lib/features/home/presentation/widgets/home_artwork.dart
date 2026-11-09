import 'package:flutter/material.dart';

/// Decorative images from the Home reference and the supplied background.
class HomeArtwork extends StatelessWidget {
  const HomeArtwork(this.file, {super.key, this.fit = BoxFit.cover});

  final String file;
  final BoxFit fit;

  static const directory = 'assets/images/home';

  @override
  Widget build(BuildContext context) => Image.asset(
        '$directory/$file.png',
        fit: fit,
        excludeFromSemantics: true,
      );
}
