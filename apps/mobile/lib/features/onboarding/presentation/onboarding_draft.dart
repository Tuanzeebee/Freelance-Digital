import 'package:flutter/material.dart';

import 'goal_selection_screen.dart';
import 'interest_selection_screen.dart';
import 'widgets/discovery_source_card.dart';
import 'widgets/onboarding_role_card.dart';

/// Local UI preferences, shared only by the routes of one onboarding flow.
/// This draft grants no account role and creates no authenticated session.
class OnboardingDraft extends ChangeNotifier {
  OnboardingDraft.fromQuery(Map<String, String> query)
      : role = _read(OnboardingRole.values, query['role']),
        source = _read(DiscoverySource.values, query['source']),
        interest = _read(OnboardingInterest.values, query['interest']),
        goal = _read(OnboardingGoal.values, query['goal']);

  OnboardingRole role;
  DiscoverySource source;
  OnboardingInterest interest;
  OnboardingGoal goal;

  static T _read<T extends Enum>(List<T> values, String? name) => values
      .firstWhere((value) => value.name == name, orElse: () => values.first);

  static bool isComplete(Map<String, String> query) =>
      OnboardingRole.values.any((v) => v.name == query['role']) &&
      DiscoverySource.values.any((v) => v.name == query['source']) &&
      OnboardingInterest.values.any((v) => v.name == query['interest']) &&
      OnboardingGoal.values.any((v) => v.name == query['goal']);

  Map<String, String> get query => {
        'role': role.name,
        'source': source.name,
        'interest': interest.name,
        'goal': goal.name,
      };

  void update(
      {OnboardingRole? role,
      DiscoverySource? source,
      OnboardingInterest? interest,
      OnboardingGoal? goal}) {
    this.role = role ?? this.role;
    this.source = source ?? this.source;
    this.interest = interest ?? this.interest;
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
