# ADR-040: Mobile onboarding review draft

Date: 2026-10-28

The five-screen Flutter onboarding flow ends with a review of role, discovery
source, interest and goal. The review must display the actual choices and allow
editing any choice without losing the others or restoring stale values on Back.

Use one route-owned `OnboardingDraft` (`ChangeNotifier`) for the flow, passed to
child routes through GoRouter `extra`. The entry route owns its lifetime; child
routes listen to the same draft. Selection screens accept initial values and
resynchronize when committed draft values change. Local changes commit only on
the screen's action button; leaving an editor without saving discards them.

Review edits reuse the existing selection screens with `edit=review`; saving
updates the draft and pops back to review. A direct review link requires all four
valid enum values; missing or invalid values redirect to role selection.

The draft contains UI preferences only. It does not create a session, grant an
account role, or persist to the server. Confirmation opens the existing login
screen with the latest choices. Authentication and durable persistence remain
separate work. No dependency is added for this local flow.

Verification: widget tests cover the complete flow, editing, cancelling edits,
Back followed by forward navigation, invalid links and 200% text scaling.
