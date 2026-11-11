import 'package:flutter/material.dart';
import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_radius.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'home_icons.dart';

class HomeBottomNav extends StatelessWidget {
  static const messagesIndex = 2;
  static const accountIndex = 3;
  static const moreIndex = 4;

  const HomeBottomNav(
      {super.key,
      required this.currentIndex,
      required this.onTap,
      this.unreadMessages = 0});
  final int currentIndex;
  final ValueChanged<int> onTap;
  final int unreadMessages;

  @override
  Widget build(BuildContext context) {
    const items = <(IconData, String)>[
      (HomeIcons.house, 'Trang chủ'),
      (HomeIcons.compass, 'Khám phá'),
      (HomeIcons.message, 'Tin nhắn'),
      (HomeIcons.user, 'Tài khoản'),
      (Icons.grid_view_rounded, 'Thêm'),
    ];
    return _navigationBar(items);
  }

  Widget _navigationBar(List<(IconData, String)> items) => DecoratedBox(
        decoration: const BoxDecoration(
          color: AppColors.surface,
          border: Border(top: BorderSide(color: AppColors.borderSoft)),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 7, 12, 6),
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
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
        ),
      );
}
