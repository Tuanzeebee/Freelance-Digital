import 'package:flutter/material.dart';

/// Clips decorative artwork from the supplied reference. UI text stays native.
class HomeArtwork extends StatelessWidget {
  const HomeArtwork({super.key, required this.region, this.scale = 1});
  final Rect region;
  final double scale;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: region.width * scale,
        height: region.height * scale,
        child: ClipRect(
            child: Stack(children: <Widget>[
          Positioned(
            left: -region.left * scale,
            top: -region.top * scale,
            width: 354 * scale,
            height: 817 * scale,
            child: Image.asset('assets/images/home_reference.png',
                fit: BoxFit.fill, excludeFromSemantics: true),
          ),
        ])),
      );
}
