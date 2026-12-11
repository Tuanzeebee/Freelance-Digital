# ADR-067: Mask offensive words in user text

- **Status:** Proposed (09/12/2026)
- **Context:** owner request 09/12/2026: offensive words typed into job, asset, profile, chat and proposal text are shown as `***`. Owner decisions: mask and keep the post (no rejection), all five areas, word list first (no model).

## Context

ADR-035 moderates images with a local NSFW model. Text has no check: a job title, an asset tag or a chat message can carry any insult and is shown to everyone as typed.

A text model (PhoBERT/ViSoBERT trained on ViHSD, toxic-bert for English) scores a whole sentence. It cannot point at the word to mask, would add hundreds of MB of weights and RAM on the single host (ADR-057), and would have to go through RabbitMQ like images. A word list masks the exact word, runs in under a millisecond inside the request, and needs no new dependency (`golang.org/x/text` is already in every service).

## Decision

| # | Decision |
|---|---|
| T1 | Shared Go module `packages/go-profanity` (same pattern as `go-filescan`): `profanity.Mask(s) string` replaces each listed word with one `*` per letter. Text without a match is returned unchanged; text with one is returned in NFC. |
| T2 | Lists `vi.txt` and `en.txt` are embedded. They are derived from blue-eyes-vn/vietnamese-offensive-words (MIT) and LDNOOBW (CC-BY-4.0), credited in `NOTICE`, and filtered by hand: an entry that also reads as an ordinary word is left out (unaccented Vietnamese such as `buoi`, `cac`, `deo`, `bo me`, `cao lon`; `dm` = direct message, `dml` = SQL, `del`, `ml`; `dell ...`; English `nude`, `panties`, `hardcore`, `xxx`, `cum`, `ass`, `dick`). |
| T3 | Whole words and short phrases only, never substrings ("class", "assessment" stay). Lowercase, NFC (macOS sends Vietnamese decomposed). Each word is also tried with leet digits as letters (`sh1t`), with letters repeated three or more times shortened (`đmmmm`, `fuuuck`), and single letters split by `. - _ *` or one space are joined (`đ.m`, `v c l`). A word that splits entirely into listed words or phrases written without spaces is masked whole (`cặccặccặc`, `mẹchamày`, `fuckfuck`; added 11/12/2026); a word with any unlisted part (`cặcxyz`, `classclass`) is left as it is. Tone marks are never removed before matching: without them `cặc` would equal `các`. |
| T4 | Each service masks in its usecase before it saves, so the stored text is the masked text and every reader (web, mobile, MCP, admin) sees the same thing. No original is kept. No service calls another. |
| T5 | Scope and where it runs: job title, description, summary, skills, deliverables, target audience (`tidy`, so create, edit and MCP drafts); proposal cover letter (`ProposalUsecase.Submit`); asset title, description, tags (`checkTitle`, `checkDescription`, `normalizeTags`, shared by POST, PATCH, upload session and MCP drafts); profile display name, headline, bio (`validateProfileInput`); skill proposals (`ProposeSkill`: a name that is only an offensive word folds to an empty slug and is refused); chat message body (`ChatUsecase.Send`). Display name was added to the owner's list because it is shown like the headline. |
| T6 | A word joins a list only with a test sentence that must stay unmasked (`TestMask_OrdinaryText_Unchanged`). |

## Consequences and limits

- Insults written without listed words, words glued to other text (`fuckingawesome`), spellings not in the list, and images of text all pass. A text model can be added later as a second layer for review, not for masking.
- Masking is permanent: a false positive loses the word for good. That is why the lists stay short and every exclusion is tested.
- The lists ship with the service image: changing them means a release.

## Phases

1. `packages/go-profanity` + lists + tests. Done 09/12, coverage 97.3%.
2. Wired into job-service, asset-service, user-service and notification-service, with tests per field; Dockerfiles copy the package; CI path filters and a `go-profanity` unit job. Done 09/12.
3. Local stack check, done 09/12: `scripts/e2e_profanity.mjs` through the real gateway passes 14 checks (job fields, guest read, proposal, profile, skill proposal refused, asset title/description/tags, chat as the reader sees it, ordinary words kept). The public job list on the web shows the masked title. Staging after merge.
