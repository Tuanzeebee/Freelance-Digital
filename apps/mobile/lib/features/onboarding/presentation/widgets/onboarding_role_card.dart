import 'package:flutter/material.dart';

import '../../../../core/config/theme/app_colors.dart';
import '../../../../core/config/theme/app_gradients.dart';
import 'onboarding_choice_surface.dart';
import '../../../../core/config/theme/app_typography.dart';

enum OnboardingRole {
  freelancer(
      'Freelancer & Chuyên gia',
      'Đăng bán sản phẩm số, nhận job và xây dựng danh tiếng.',
      Icons.person_rounded),
  client('Khách hàng', 'Mua tài sản số, thuê freelancer và giao dịch an toàn.',
      Icons.work_rounded),
  business(
      'Doanh nghiệp',
      'Tìm giải pháp, quản lý đội nhóm và mở rộng hợp tác.',
      Icons.apartment_rounded),
  auditor(
      'Kiểm định viên bảo mật',
      'Đánh giá bảo mật, xác minh chất lượng và hỗ trợ audit.',
      Icons.verified_user_rounded);

  const OnboardingRole(this.title, this.description, this.icon);
  final String title;
  final String description;
  final IconData icon;
}

/// A single selection option; the parent owns the selected role.
class OnboardingRoleCard extends StatelessWidget {
  const OnboardingRoleCard({
    super.key,
    required this.role,
    required this.selected,
    required this.onTap,
    this.scale = 1,
  });

  final OnboardingRole role;
  final bool selected;
  final VoidCallback onTap;
  final double scale;

  @override
  Widget build(BuildContext context) => OnboardingChoiceSurface(
        selected: selected,
        onTap: onTap,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: 85 * scale),
          child: Padding(
            padding: EdgeInsets.symmetric(
                horizontal: 16 * scale, vertical: 12 * scale),
            child: Row(children: [
              ExcludeSemantics(
                child: ShaderMask(
                  shaderCallback: AppGradients.primary.createShader,
                  child: SizedBox(
                    width: 56 * scale,
                    child: role == OnboardingRole.freelancer
                        ? SizedBox(
                            height: 50 * scale,
                            child:
                                Stack(alignment: Alignment.center, children: [
                              Positioned(
                                  top: 0,
                                  left: 3 * scale,
                                  child: Icon(role.icon,
                                      color: Colors.white, size: 42 * scale)),
                              Positioned(
                                  bottom: 0,
                                  right: 0,
                                  child: Icon(Icons.laptop_mac_rounded,
                                      color: Colors.white, size: 33 * scale)),
                            ]),
                          )
                        : Icon(role.icon,
                            color: Colors.white, size: 48 * scale),
                  ),
                ),
              ),
              SizedBox(width: 23 * scale),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(role.title,
                        style:
                            AppTypography.sized(16, base: AppTypography.bodyLG)
                                .copyWith(
                          height: 1.25,
                          fontWeight: FontWeight.w700,
                        )),
                    SizedBox(height: 3 * scale),
                    Text(role.description,
                        style: AppTypography.sized(14).copyWith(
                          height: 1.35,
                        )),
                  ],
                ),
              ),
              SizedBox(width: 9 * scale),
              Icon(Icons.chevron_right_rounded,
                  color: selected ? AppColors.primary : AppColors.textSecondary,
                  size: 24 * scale),
            ]),
          ),
        ),
      );
}
