import 'package:flutter/material.dart';
import 'discovery_source_icon.dart';
import 'onboarding_grid_card.dart';
import '../../../../core/config/app_prefs.dart';

enum DiscoverySource {
  youtube('youtube', 'YouTube'),
  tiktok('tiktok', 'TikTok'),
  facebook('facebook_x', 'Facebook'),
  google('google', 'Google Search'),
  friends('friend_referral', 'Bạn bè giới thiệu', 'A friend'),
  // ponytail: user-service has no Web3 community source, so it counts as
  // `other` until the backend adds one.
  web3('other', 'Cộng đồng Web3', 'Web3 community'),
  other('other', 'Khác', 'Other');

  const DiscoverySource(this.apiValue, this._label, [this._labelEn]);

  /// Value of `entity.OnboardingSources` in user-service.
  final String apiValue;
  final String _label;
  final String? _labelEn;
  String get label => _labelEn == null ? _label : tr(_label, _labelEn);
}

class DiscoverySourceCard extends StatelessWidget {
  const DiscoverySourceCard({
    super.key,
    required this.source,
    required this.selected,
    required this.onTap,
    this.scale = 1,
  });
  final DiscoverySource source;
  final bool selected;
  final VoidCallback onTap;
  final double scale;

  @override
  Widget build(BuildContext context) => OnboardingGridCard(
    label: source.label,
    icon: DiscoverySourceIcon(
      source: source,
      size: 32 * scale,
      selected: selected,
    ),
    minHeight: source == DiscoverySource.other ? 76 : 92,
    selected: selected,
    onTap: onTap,
    scale: scale,
  );
}
