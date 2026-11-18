import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_models.dart';
import 'package:freelance_digital_mobile/features/profile/data/profile_repository.dart';

import 'support/api_fakes.dart';

void main() {
  (ApiProfileRepository, FakeAdapter) repo() {
    final (api, adapter) = client(
      (_) => json(200, ok({'skills': []})),
      FakeTokens('t'),
    );
    return (ApiProfileRepository(api), adapter);
  }

  test('setSkills_keepsLevelAndYears', () async {
    final (r, adapter) = repo();
    final kept = ProfileSkill.fromApi({
      'skill_id': 's1',
      'name': 'Go',
      'level': 'expert',
      'years': 4,
      'status': 'active',
    });
    await r.setSkills([kept, const ProfileSkill(skillId: 's2', name: 'Dart')]);
    expect(adapter.requests.single.data, {
      'skills': [
        {'skill_id': 's1', 'level': 'expert', 'years': 4},
        {'skill_id': 's2'},
      ],
    });
  });

  test('fromApi_missingLevelAndYears_sendsNeither', () async {
    final (r, adapter) = repo();
    final skill = ProfileSkill.fromApi({'skill_id': 's1', 'name': 'Go'});
    expect(skill.level, isNull);
    expect(skill.years, isNull);
    await r.setSkills([skill]);
    expect(adapter.requests.single.data, {
      'skills': [
        {'skill_id': 's1'},
      ],
    });
  });

  test('fromApi_keepsPendingStatus', () {
    final skill = ProfileSkill.fromApi({
      'skill_id': 's1',
      'name': 'Zig',
      'status': 'pending',
    });
    expect(skill.status, 'pending');
  });
}
