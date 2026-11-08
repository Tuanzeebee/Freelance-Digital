import 'package:flutter/material.dart';

import '../../../../core/config/theme/ref_tokens.dart';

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
        label: 'Mã QR mẫu cho đơn $seed, không quét được',
        child: Container(
          width: 220 * scale,
          height: 220 * scale,
          padding: EdgeInsets.all(14 * scale),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(11 * scale),
            border: Border.all(color: RefTokens.cardBorder),
          ),
          child: CustomPaint(painter: _QrPainter(seed)),
        ),
      );
}

class _QrPainter extends CustomPainter {
  _QrPainter(this.seed);
  final String seed;
  static const _n = 25;

  @override
  void paint(Canvas canvas, Size size) {
    final cell = size.width / _n;
    final ink = Paint()..color = RefTokens.ink;
    var state =
        seed.codeUnits.fold<int>(17, (h, c) => (h * 31 + c) & 0x7fffffff);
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
                  Rect.fromLTWH(x * cell, y * cell, cell, cell)
                      .deflate(cell * .06),
                  Radius.circular(cell * .2)),
              ink);
        }
      }
    }
    for (final (ox, oy) in [(0, 0), (_n - 7, 0), (0, _n - 7)]) {
      final o = Offset(ox * cell, oy * cell);
      canvas.drawRRect(
          RRect.fromRectAndRadius(
              o & Size.square(cell * 7), Radius.circular(cell * 1.6)),
          ink);
      canvas.drawRRect(
          RRect.fromRectAndRadius(
              (o + Offset(cell, cell)) & Size.square(cell * 5),
              Radius.circular(cell)),
          Paint()..color = Colors.white);
      canvas.drawRRect(
          RRect.fromRectAndRadius(
              (o + Offset(cell * 2, cell * 2)) & Size.square(cell * 3),
              Radius.circular(cell * .7)),
          ink);
    }
    // Brand mark in the centre, as VietQR images carry the bank logo.
    final c = size.center(Offset.zero);
    canvas.drawRRect(
        RRect.fromRectAndRadius(
            Rect.fromCenter(center: c, width: cell * 5.4, height: cell * 5.4),
            Radius.circular(cell * 1.4)),
        Paint()..color = Colors.white);
    canvas.drawRRect(
        RRect.fromRectAndRadius(
            Rect.fromCenter(center: c, width: cell * 4, height: cell * 4),
            Radius.circular(cell)),
        Paint()..color = RefTokens.blue);
  }

  @override
  bool shouldRepaint(_QrPainter old) => old.seed != seed;
}
