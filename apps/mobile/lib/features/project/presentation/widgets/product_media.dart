import 'package:flutter/material.dart';

/// Only product imagery is clipped from the reference; controls and copy are native.
class ProductMedia extends StatelessWidget {
  const ProductMedia(
      {super.key, required this.region, this.width, this.height});
  final Rect region;
  final double? width;
  final double? height;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: width ?? region.width,
        height: height ?? region.height,
        child: ClipRect(child: LayoutBuilder(builder: (context, constraints) {
          final sx = constraints.maxWidth / region.width;
          final sy = constraints.maxHeight / region.height;
          return Stack(children: <Widget>[
            Positioned(
              left: -region.left * sx,
              top: -region.top * sy,
              width: 353 * sx,
              height: 817 * sy,
              child: Image.asset('assets/images/product_reference.png',
                  fit: BoxFit.fill, excludeFromSemantics: true),
            ),
          ]);
        })),
      );
}
