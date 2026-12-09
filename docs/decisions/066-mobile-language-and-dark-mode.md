# ADR-066: Mobile language (VI/EN) and dark mode

- **Status:** Proposed (08/12/2026)
- **Context:** plan `docs/superpowers/plans/2026-12-08-mobile-ux-update.md`, item 4 of the owner's request of 08/12/2026. Owner decisions: English as the second language, Vietnamese and light mode by default, "Navy Prova" dark palette, translation in phases.

## Context

`apps/mobile` had about 2,500 Vietnamese string literals and more than 800 uses of fixed `AppColors` constants, with only a light theme. The Settings rows "Chế độ hiển thị" and "Ngôn ngữ" were placeholders. CLAUDE.md forbids new dependencies without approval, so neither `intl` (needed by `flutter gen-l10n`) nor `shared_preferences` was available.

## Decision

| # | Decision |
|---|---|
| L1 | `AppPrefs` (`lib/core/config/app_prefs.dart`) holds the language (`vi`, `en`; default `vi`) and the display mode (`light`, `dark`, `system`; default `light`), saved with `flutter_secure_storage` (namespace `prova_prefs`). `main()` loads them before `runApp`. |
| L2 | Text goes through `tr('vi', 'en')`, with both languages side by side at the call site. No ARB files and no code generation: no new dependency, and a screen stays readable in either language. |
| L3 | When either preference changes, `ProvaApp` switches `locale`, `theme`/`themeMode`, and marks every element for rebuild. State is kept (the navigator is not re-keyed). `tr()` and the colours therefore need no `BuildContext`. |
| L4 | The neutral `AppColors` (surfaces, text, borders, explore neutrals), `RefTokens` and `JobsStyle` become getters with a light and a dark value. Ramp `TextStyle`s carrying a neutral colour become getters too, and `AppText` keeps `const` constructors through static tear-offs. Brand, semantic and on-dark colours stay `const`. Screen-specific tints use `AppColors.tone(light, dark)`. |
| L5 | A colour that follows the theme is never stored in a `static final` (it would freeze at first read); constant tables that hold such colours or texts become getters. |
| L6 | Dark palette "Navy Prova": page `#020617`, cards `#0F172A`, text `#F1F5F9` / `#94A3B8`, borders `#1E293B` (full table in `apps/mobile/DESIGN.md`). |
| L7 | The Play build (ADR-055) keeps its wording rules in English: no escrow, NFT, on-chain or crypto wording. `test/english_core_test.dart` checks this. |
| L8 | Translation lands by screen group: shell, onboarding, sign-in, home and settings first, then jobs and contracts, then marketplace/orders/cases/wallet, then inbox/profile/account settings/explore. An untranslated string stays Vietnamese. Dark mode covers the whole app at once, because a half-dark app has unreadable screens. |

## Consequences

- Removing `const` from many widget trees costs small per-build allocations. No frame-time change is visible.
- `test/dark_mode_screens_test.dart` walks the main routes in dark mode and fails on text below 3:1 contrast against its painted ground, or on a light page. It cannot read bitmaps, so image-backed headers are checked on renders (`tool/render_ux.dart`, `RENDER_DARK=1`, `RENDER_EN=1`).
- Values sent to the API (onboarding `apiValue`, enum wire names) are never translated; only labels are.
- Upgrade path: if the app needs a third language, move the `tr()` pairs to ARB files with `flutter gen-l10n`. That needs the owner to approve adding `intl` as a direct dependency.

## Status note (09/12/2026): all screens done

- Every screen group from L8 reads in English: jobs and contracts, marketplace/orders/cases/wallet/billing, inbox, notifications (push texts too, and the background push isolate loads the language), profile, account settings, explore, API error messages and the time words in `formatters.dart`.
- Strings that stay Vietnamese on purpose carry a `// vi-only:` comment (or a `vi-only-begin`/`vi-only-end` block, or a `vi-only-file` header): preview demo data, the license clauses (a legal text under Vietnamese law), a language's own name "Tiếng Việt", the currency sign `đ`, and the letter tables used for search folding.
- The Play build also lost three older on-chain/NFT wordings, in both languages: the asset page says "blockchain", and the profile and portfolio say "Chứng nhận sở hữu" / "Ownership proofs" with a "Chứng nhận" / "Proofs" tab.
- Also in the Play build: My assets and the NFT page say "Chứng nhận sở hữu" / "Ownership proof"; `store_build_wording_test.dart` checks every screen without a path parameter in both languages.
- Tests: `english_jobs_test.dart`, `english_market_test.dart` and `english_rest_test.dart` (Play-build wording in English and Vietnamese, notification texts, error and time words).
