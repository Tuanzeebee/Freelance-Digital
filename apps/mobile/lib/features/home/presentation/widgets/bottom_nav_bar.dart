import 'package:flutter/material.dart';
import '../../../../core/config/theme/app_typography.dart';

class HomeBottomNav extends StatelessWidget {
  static const messagesIndex = 3;
  static const accountIndex = 4;

  const HomeBottomNav(
      {super.key,
      required this.currentIndex,
      required this.onTap,
      this.onFabTap,
      this.scale = 1});
  final int currentIndex;
  final ValueChanged<int> onTap;
  final VoidCallback? onFabTap;
  final double scale;

  @override
  Widget build(BuildContext context) {
    const items = <(IconData, String)>[
      (Icons.home_rounded, 'Trang chủ'),
      (Icons.search_rounded, 'Khám phá'),
      (Icons.add_box_rounded, 'Đăng bán'),
      (Icons.sms_outlined, 'Tin nhắn'),
      (Icons.person_outline_rounded, 'Tài khoản'),
    ];
    return DecoratedBox(
      decoration: const BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: Color(0xFFEDF0F6)))),
      child: SafeArea(
          top: false,
          child: Padding(
            padding: EdgeInsets.only(top: 8 * scale, bottom: 2 * scale),
            child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: List<Widget>.generate(5, (int i) {
                  final color = currentIndex == i
                      ? const Color(0xFF0067FF)
                      : const Color(0xFF7584A2);
                  return Expanded(
                      child: Semantics(
                    selected: currentIndex == i,
                    child: InkResponse(
                      onTap: i == 2 ? onFabTap : () => onTap(i),
                      child: Padding(
                        padding: EdgeInsets.symmetric(vertical: 3 * scale),
                        child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              Icon(items[i].$1, size: 24 * scale, color: color),
                              SizedBox(height: 3 * scale),
                              Text(items[i].$2,
                                  textAlign: TextAlign.center,
                                  style: AppTypography.sized(9.5,
                                          base: AppTypography.bodyLG)
                                      .copyWith(
                                    color: color,
                                    height: 1.2,
                                    fontWeight: currentIndex == i
                                        ? FontWeight.w600
                                        : FontWeight.w400,
                                  )),
                            ]),
                      ),
                    ),
                  ));
                })),
          )),
    );
  }
}
