import 'package:flutter/material.dart';

import '../../../../core/config/theme/ref_tokens.dart';
import '../../../../shared/widgets/prova_logo.dart';
import '../../../../core/config/app_prefs.dart';

/// Stand-in for the VietQR image (`QRPayment.qr_url`) until checkout calls
/// escrow-service. It is a decorative pattern seeded by the order code, not a
/// scannable code, and says so.
class SampleQr extends StatelessWidget {
  const SampleQr(this.seed, {super.key, required this.scale});
  final String seed;
  final double scale;

  @override
  Widget build(BuildContext context) => Semantics(
    image: true,
    label: tr(
      'Mã QR mẫu cho đơn $seed, không quét được',
      'Sample QR for order $seed, not scannable',
    ),
    child: Container(
      width: 220 * scale,
      height: 220 * scale,
      padding: EdgeInsets.all(14 * scale),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18 * scale),
        border: Border.all(color: RefTokens.searchBorder),
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Positioned.fill(child: CustomPaint(painter: _QrPainter(seed))),
          Container(
            width: 64 * scale,
            height: 64 * scale,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(15 * scale),
            ),
            child: ProvaLogoMark(size: 42 * scale),
          ),
        ],
      ),
    ),
  );
}

class _QrPainter extends CustomPainter {
  _QrPainter(this.seed);
  final String seed;
  static const _n = 29;

  @override
  void paint(Canvas canvas, Size size) {
    final cell = size.width / _n;
    final ink = Paint()..color = RefTokens.ink;
    var state = seed.codeUnits.fold<int>(
      17,
      (h, c) => (h * 31 + c) & 0x7fffffff,
    );
    bool next() {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state % 100 < 47;
    }

    bool inFinder(int x, int y) {
      bool near(int ox, int oy) =>
          x >= ox && x < ox + 8 && y >= oy && y < oy + 8;
      return near(0, 0) || near(_n - 8, 0) || near(0, _n - 8);
    }

    for (var y = 0; y < _n; y++) {
      for (var x = 0; x < _n; x++) {
        final dark = next();
        if (!inFinder(x, y) && dark) {
          canvas.drawRRect(
            RRect.fromRectAndRadius(
              Rect.fromLTWH(x * cell, y * cell, cell, cell).deflate(cell * .04),
              Radius.circular(cell * .08),
            ),
            ink,
          );
        }
      }
    }
    for (final (ox, oy) in [(0, 0), (_n - 7, 0), (0, _n - 7)]) {
      final o = Offset(ox * cell, oy * cell);
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          o & Size.square(cell * 7),
          Radius.circular(cell * 1.6),
        ),
        ink,
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          (o + Offset(cell, cell)) & Size.square(cell * 5),
          Radius.circular(cell),
        ),
        Paint()..color = Colors.white,
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          (o + Offset(cell * 2, cell * 2)) & Size.square(cell * 3),
          Radius.circular(cell * .7),
        ),
        ink,
      );
    }
  }

  @override
  bool shouldRepaint(_QrPainter old) => old.seed != seed;
}
