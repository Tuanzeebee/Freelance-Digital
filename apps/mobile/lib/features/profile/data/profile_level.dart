import 'profile_models.dart';
import '../../../core/config/app_prefs.dart';

/// Profile levels, the same rules as web `lib/profileLevel.ts`: L2 needs a
/// headline, a bio and one skill; L3 is an approved KYC and does not need L2.
enum L2Item { headline, bio, skills }

enum ProfileSuggestion { avatar, portfolio, social }

enum ApplyItem { headline, skills }

List<String> get profileLevelNames => [
  tr('Cơ bản', 'Basic'),
  tr('Hoàn chỉnh', 'Complete'),
  'KYC Verified',
];

typedef ProfileLevel = ({
  int level,
  bool l2Done,
  bool kyc,
  List<L2Item> l2Missing,
  List<ProfileSuggestion> suggestions,
});

bool _filled(String? value) => value?.trim().isNotEmpty ?? false;

bool _hasSkill(Profile p) =>
    p.skills.any((s) => s.skillId.isNotEmpty || _filled(s.name));

ProfileLevel profileLevel(Profile p) {
  final missing = [
    if (!_filled(p.headline)) L2Item.headline,
    if (!_filled(p.bio)) L2Item.bio,
    if (!_hasSkill(p)) L2Item.skills,
  ];
  final kyc = p.kycStatus == 'approved';
  final l2Done = missing.isEmpty;
  return (
    level: kyc
        ? 3
        : l2Done
        ? 2
        : 1,
    l2Done: l2Done,
    kyc: kyc,
    l2Missing: missing,
    suggestions: [
      if (!_filled(p.avatarUrl)) ProfileSuggestion.avatar,
      if (!_filled(p.portfolioUrl)) ProfileSuggestion.portfolio,
      if (![p.github, p.twitter, p.telegram].any(_filled))
        ProfileSuggestion.social,
    ],
  );
}

/// What applying still needs: the two things a client reads first.
List<ApplyItem> applyMissing(Profile p) => [
  if (!_filled(p.headline)) ApplyItem.headline,
  if (!_hasSkill(p)) ApplyItem.skills,
];
