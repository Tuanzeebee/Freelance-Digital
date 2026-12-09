import 'package:flutter/material.dart';

import '../../../../core/config/app_prefs.dart';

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
    // The crops carry the reference's white tile; round it on dark panels.
    child: ClipRRect(
      borderRadius: BorderRadius.circular(AppPrefs.dark ? width * 0.22 : 0),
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
