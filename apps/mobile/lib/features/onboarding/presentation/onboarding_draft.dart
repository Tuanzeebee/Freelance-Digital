import 'package:flutter/material.dart';

import 'goal_selection_screen.dart';
import 'interest_selection_screen.dart';
import 'widgets/discovery_source_card.dart';
import 'widgets/onboarding_icon_tile.dart';
import 'widgets/onboarding_role_card.dart';

/// Local UI preferences, shared only by the routes of one onboarding flow.
/// This draft grants no account role and creates no authenticated session.
class OnboardingDraft extends ChangeNotifier {
  OnboardingDraft.fromQuery(Map<String, String> query)
      : role = _readRole(query['role']) ?? OnboardingRole.freelancer,
        source = _read(DiscoverySource.values, query['source']),
        _interests = _readInterests(query['interest']),
        goal = _read(OnboardingGoal.values, query['goal']);

  OnboardingRole role;
  DiscoverySource source;
  Set<OnboardingInterest> _interests;
  Set<OnboardingInterest> get interests => _interests;
  OnboardingGoal goal;

  static T _read<T extends Enum>(List<T> values, String? name) => values
      .firstWhere((value) => value.name == name, orElse: () => values.first);

  static OnboardingRole? _readRole(String? name) {
    if (name == 'auditor') return OnboardingRole.studio;
    return OnboardingRole.values.where((role) => role.name == name).firstOrNull;
  }

  static Set<OnboardingInterest> _readInterests(String? raw) {
    final names = raw?.split(',').toSet() ?? const <String>{};
    final valid =
        OnboardingInterest.values.where((value) => names.contains(value.name));
    return Set.unmodifiable(
        valid.isEmpty ? const [OnboardingInterest.sourceCode] : valid);
  }

  static bool isComplete(Map<String, String> query) =>
      _readRole(query['role']) != null &&
      DiscoverySource.values.any((v) => v.name == query['source']) &&
      query['interest']?.split(',').every(
              (name) => OnboardingInterest.values.any((v) => v.name == name)) ==
          true &&
      OnboardingGoal.values.any((v) => v.name == query['goal']);

  Map<String, String> get query => {
        'role': role.name,
        'source': source.name,
        'interest': interests.map((value) => value.name).join(','),
        'goal': goal.name,
      };

  /// Body of `PUT /api/v1/me/onboarding`, sent once after sign-in.
  Map<String, Object> get apiBody => {
        'persona': role.apiValue,
        'source': source.apiValue,
        'domains': [for (final interest in interests) interest.apiValue],
        'primary_goal': goal.apiValue,
      };

  void update(
      {OnboardingRole? role,
      DiscoverySource? source,
      Set<OnboardingInterest>? interests,
      OnboardingGoal? goal}) {
    this.role = role ?? this.role;
    this.source = source ?? this.source;
    if (interests != null && interests.isNotEmpty) {
      _interests =
          Set.unmodifiable(OnboardingInterest.values.where(interests.contains));
    }
    this.goal = goal ?? this.goal;
    notifyListeners();
  }
}

/// Own the draft at the entry route; child routes borrow the same instance.
class OnboardingDraftView extends StatefulWidget {
  const OnboardingDraftView(
      {super.key,
      this.draft,
      required this.initialQuery,
      required this.builder});

  final OnboardingDraft? draft;
  final Map<String, String> initialQuery;
  final Widget Function(BuildContext, OnboardingDraft) builder;

  @override
  State<OnboardingDraftView> createState() => _OnboardingDraftViewState();
}

class _OnboardingDraftViewState extends State<OnboardingDraftView> {
  late final OnboardingDraft _draft;
  late final bool _ownsDraft;

  @override
  void initState() {
    super.initState();
    _ownsDraft = widget.draft == null;
    _draft = widget.draft ?? OnboardingDraft.fromQuery(widget.initialQuery);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    precacheOnboardingImages(context);
  }

  @override
  void dispose() {
    if (_ownsDraft) {
      _draft.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: _draft,
        builder: (context, _) => widget.builder(context, _draft),
      );
}
