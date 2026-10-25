# ADR-027: Stable hydration identity and loading animation

## Application root

Keep ClientLayout's outer element as `<section id="prova-root" aria-label="Prova">`
with its existing classes. The bundled Next React DOM runtime matches a root
host element by tag before checking attributes. A third-party div prepended to
body can therefore be claimed as the app's old generic div root. React then
looks for application children inside the wrong, usually empty, element.

This explains why deferring individual children only moved the reported failure
from a motion div to Header and then main. Those containment guards have been
removed. The Header, progress/loading layers and actual page render on the
server again; no global warning suppression or app-wide SSR disabling is added.

The existing `canHydrateInstance` implementation in
`node_modules/next/dist/compiled/react-dom/cjs/react-dom.development.js` documents
this prepended-body-div edge case. Its root/singleton logic skips differing
element types, so a section root avoids accidentally adopting that div. Keep the
actual root DOM node and leave external nodes alone.

## Evidence and limits

The user's signed-out Brave stack was reproduced exactly by inserting an empty
div before the server-rendered app, before hydration: `Expected server HTML to
contain a matching main in div`, at ClientLayout. No wallet login was needed.
The same test passes with the section root, preserving the original server root
through hydration and repeated reloads. The specific extension/browser feature
that inserts a node in the user's normal profile is not identified; reproducing
the mechanism does not identify the actor.

## Loading animation

LoadingOverlay had an independent mismatch: Motion's useReducedMotion hook gets
an unknown preference on the server and true immediately in a reduced-motion
browser. Use a single progress element with CSS animation and
`motion-safe`/`motion-reduce` media variants so both render the same markup.

## Regression checks

`scripts/e2e_home_hydration.mjs` uses a dedicated test browser/CDP profile. Set
`HYDRATION_TEST_EXTRA_NODE=1` to insert a div before the app, and
`HYDRATION_TEST_ANONYMOUS=1` to clear test cookies and assert the page stays
signed out. `HYDRATION_TEST_RELOADS=2` repeats reloads. The test requires actual
React attachment, no hydration errors/overlay, and preservation of the original
server root, not just error-free static HTML. Never use a personal browser
profile. Optional generated SIWE credentials remain in memory/the test profile
and must never be printed or committed.

Header/component tests also verify SSR header/main node preservation with a
restored account, working avatar/navigation, and both reduced-motion settings.

Validated on 2026-10-25: the prepended-div test fails before the root change with
the same missing-main stack as the user's log, and passes afterward on signed-out
Brave with two reloads/reduced motion and signed-out Chrome with a reload. Brave
also passes without the injected test node. All runs preserve the actual server
root, with no hydration errors. The 10 targeted Header/loading/avatar tests,
TypeScript and changed-file ESLint pass. Graph refresh was attempted but the
graphify command remains unavailable on this host.
