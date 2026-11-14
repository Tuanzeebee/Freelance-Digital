import 'package:flutter/material.dart';

/// Only the supplied brand/provider icons are clipped; all UI is native Flutter.
class LoginReferenceIcon extends StatelessWidget {
  const LoginReferenceIcon({
    super.key,
    required this.region,
    required this.width,
    required this.height,
  });
  final Rect region;
  final double width;
  final double height;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: width,
    height: height,
    child: ClipRect(
      child: Stack(
        children: [
          Positioned(
            left: -region.left * width / region.width,
            top: -region.top * height / region.height,
            width: 941 * width / region.width,
            height: 1672 * height / region.height,
            child: Image.asset(
              'assets/images/login_reference.png',
              fit: BoxFit.fill,
              excludeFromSemantics: true,
            ),
          ),
        ],
      ),
    ),
  );
}
