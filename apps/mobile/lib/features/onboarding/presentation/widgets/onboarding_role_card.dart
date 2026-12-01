import 'package:flutter/material.dart';

import '../../../../shared/widgets/store_purchase_notice.dart';
import '../../../../core/config/theme/app_typography.dart';
import 'onboarding_choice_surface.dart';
import 'onboarding_icon_tile.dart';

enum OnboardingRole {
  freelancer(
    'freelancer',
    'Freelancer & Chuyên gia',
    'Đăng bán sản phẩm số, nhận job và xây dựng danh tiếng.',
    OnboardingGlyph.laptop,
  ),
  client(
    'client',
    'Khách hàng',
    'Mua tài sản số, thuê freelancer và theo dõi bàn giao.',
    OnboardingGlyph.bag,
  ),
  business(
    'enterprise',
    'Doanh nghiệp',
    'Tìm giải pháp, quản lý đội nhóm và mở rộng hợp tác.',
    OnboardingGlyph.building,
  ),
  // Studios sell products, so they map to `creator` (buyer and seller);
  // `enterprise` would make the account buy-only.
  studio(
    'creator',
    'Studio',
    'Cộng tác theo nhóm, nhận dự án và bán sản phẩm số.',
    OnboardingGlyph.users,
  );

  const OnboardingRole(this.apiValue, this.title, this.description, this.icon);

  /// Value of `entity.OnboardingPersonas` in user-service.
  final String apiValue;
  final String title;
  final String description;
  final OnboardingGlyph icon;
}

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
  Widget build(BuildContext context) {
    final color = OnboardingIconTile.foreground(selected);
    return OnboardingChoiceSurface(
      selected: selected,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: 91 * scale),
        child: Padding(
          padding: EdgeInsetsDirectional.fromSTEB(
            14 * scale,
            12 * scale,
            40 * scale,
            12 * scale,
          ),
          child: Row(
            children: [
              OnboardingIconTile(
                size: 57 * scale,
                selected: selected,
                child: role.icon.image(34 * scale, color),
              ),
              SizedBox(width: 14 * scale),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      role.title,
                      style: AppTypography.headingMD.copyWith(
                        height: 1.22,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      storeBuildOf(context) && role == OnboardingRole.client
                          ? 'Tìm tài sản số, thuê freelancer và theo dõi bàn giao.'
                          : role.description,
                      style: AppTypography.bodyMD.copyWith(height: 1.3),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
