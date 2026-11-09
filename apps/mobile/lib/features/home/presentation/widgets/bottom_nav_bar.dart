import 'package:flutter/material.dart';
import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_shadows.dart';
import '../../../../core/config/theme/app_typography.dart';

class HomeBottomNav extends StatelessWidget {
  static const messagesIndex = 3;
  static const accountIndex = 4;

  const HomeBottomNav(
      {super.key,
      required this.currentIndex,
      required this.onTap,
      this.homeStyle = false,
      this.unreadMessages = 0,
      this.scale = 1});
  final int currentIndex;
  final ValueChanged<int> onTap;
  final double scale;
  final bool homeStyle;
  final int unreadMessages;

  @override
  Widget build(BuildContext context) {
    const items = <(IconData, String)>[
      (Icons.home_rounded, 'Trang chủ'),
      (Icons.search_rounded, 'Khám phá'),
      (Icons.account_balance_wallet_rounded, 'Ví'),
      (Icons.sms_outlined, 'Tin nhắn'),
      (Icons.person_outline_rounded, 'Tài khoản'),
    ];
    if (homeStyle) return _homeBar(context, items);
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
                      onTap: () => onTap(i),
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

  Widget _homeBar(BuildContext context, List<(IconData, String)> items) =>
      DecoratedBox(
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius:
              const BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
          boxShadow: AppShadows.card,
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 7, 12, 6),
            child: Row(
              children: [
                for (final (index, (icon, label)) in items.indexed)
                  Expanded(
                    child: Semantics(
                      button: true,
                      selected: index == currentIndex,
                      value: index == messagesIndex && unreadMessages > 0
                          ? '$unreadMessages tin nhắn chưa đọc'
                          : null,
                      child: Material(
                        color: index == currentIndex
                            ? AppColors.primary.withValues(alpha: 0.12)
                            : Colors.transparent,
                        borderRadius: AppRadius.cardMD,
                        child: InkWell(
                          onTap: () => onTap(index),
                          borderRadius: AppRadius.cardMD,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 5),
                            child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Badge.count(
                                    count: unreadMessages,
                                    isLabelVisible: index == messagesIndex &&
                                        unreadMessages > 0,
                                    backgroundColor: AppColors.error,
                                    child: Icon(
                                      icon,
                                      size: 23,
                                      color: index == currentIndex
                                          ? AppColors.primary
                                          : AppColors.textSecondary,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    label,
                                    textAlign: TextAlign.center,
                                    style: AppTypography.labelSM.copyWith(
                                      height: 1.12,
                                      color: index == currentIndex
                                          ? AppColors.primary
                                          : AppColors.textSecondary,
                                    ),
                                  ),
                                ]),
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      );
}
