# Verification–Escrow Substitution: Trading Ex-Ante Asset Verification Against Ex-Post Fund Custody in Digital-Asset Marketplaces

**Status: working draft, v0.1.** Results sections contain measurement protocols, not results. Nothing here has been measured yet. Every number marked `[TBM]` is *to be measured*. Do not circulate with placeholder values filled in by estimation.

---

## Abstract

Online marketplaces for digital goods — source code, templates, UI kits, datasets — face a structural problem absent from physical commerce: there is no delivery event. A digital asset is transferred at the instant of payment and cannot be recalled. Escrow, the standard institutional remedy for marketplace fraud, is therefore mis-specified in this setting: it protects buyers not against *non-delivery* but against *unsatisfactory quality*, which is a contestable judgement rather than an observable fact.

We reframe escrow duration as a decision variable rather than a fixed institutional feature, and model it as a substitute for ex-ante automated verification of the asset. We formalise a buyer-risk function jointly determined by verification recall and escrow duration, derive the resulting iso-risk frontier, and overlay two costs that the existing trust literature does not jointly consider: seller impatience for settlement, and the platform's regulatory exposure from holding customer funds.

The model predicts that above a threshold verification recall, a platform can reduce escrow duration to near zero without increasing buyer risk — thereby exiting the regulatory perimeter that fund custody triggers in several jurisdictions. We specify two empirical studies required to instantiate the model with realistic parameters: a failure taxonomy for sandboxed functional verification, and a measurement of how boilerplate-aware clone detection degrades as corpus homogeneity increases.

**Keywords:** digital goods marketplaces, escrow, code clone detection, functional verification, institutional trust, platform regulation

---

## 1. Introduction

### 1.1 The missing delivery event

Escrow in physical commerce rests on an observable, adversarially verifiable event: the goods arrive. Delivery confirmation is a fact about the world; both parties and the platform can, in principle, agree on it. Escrow releases funds when that fact obtains.

Digital goods have no such event. Once a buyer has download access, delivery is complete, instantaneous, and irreversible. What escrow protects against in this setting is not *whether the buyer received something* but *whether what they received was what was described*. That is a quality judgement, and quality judgements are contestable in a way that delivery is not.

Two consequences follow, and the literature has not connected them:

1. **Dispute volume is structurally higher.** Every dispute reduces to a subjective comparison between description and artifact. There is no fact that terminates the argument.
2. **Refund is equivalent to free distribution.** The buyer retains the file after a refund. A liberal refund policy is an unbounded liability; a restrictive one destroys buyer trust. Neither pole is viable.

### 1.2 The regulatory coupling

A second problem is jurisdictional but consequential. Escrow requires the platform to hold customer funds. In many jurisdictions, holding customer funds and disbursing them to third parties is precisely the definition of a regulated payment-intermediary activity. The mechanism that creates buyer trust is the same mechanism that creates the licensing obligation.

This produces a trilemma. A platform may have at most two of:

- **Buyer protection** — requires escrow or an equivalent recourse mechanism
- **Non-custodial operation** — avoids payment-intermediary licensing
- **Chargeback immunity** — requires irrevocable payment rails (bank transfer) over card rails

Card-based escrow gives buyer protection but incurs both licensing exposure and chargeback risk. Transfer-based escrow removes chargeback risk but retains licensing exposure. Transfer-based non-escrow removes both exposures but leaves buyers without recourse — since irrevocable rails also deny buyers the bank-mediated remedy that card rails provide.

### 1.3 Our reframing

The trilemma is binding only if buyer protection must come from *downstream* recourse. We ask whether it can be relocated *upstream*: if the platform can verify, before listing, that an asset builds, runs, is not plagiarised, and contains no malicious code, then a substantial fraction of the risk escrow exists to absorb has already been eliminated.

This suggests a **substitution relationship**: escrow duration and verification quality are alternative means to the same end. The contribution of this paper is to make that relationship explicit, quantify it, and derive the policy implications.

### 1.4 Contributions

- **C1.** A formal model of buyer risk as a joint function of ex-ante verification recall and ex-post escrow duration, yielding an iso-risk frontier (§3).
- **C2.** A failure taxonomy for sandboxed functional verification of marketplace assets, distinguishing fraud-indicating failures from environment-induced failures (§4.1).
- **C3.** A measurement of how corpus homogeneity degrades IDF-weighted boilerplate exclusion in cross-seller clone detection, yielding a minimum-diversity deployment threshold (§4.2).
- **C4.** An instantiation of the model under a concrete emerging regulatory regime, showing which architectural configurations remain feasible (§6).

We claim C1 as the primary contribution. C2 and C3 are empirical inputs required to instantiate C1 with defensible parameters; they are reported as separate studies because each is independently useful.

---

## 2. Related work and positioning

We position against three literatures that, to our knowledge, have not previously been connected.

### 2.1 Clone detection and false-positive suppression

False-positive reduction in code clone detection is a mature field spanning text-, token-, tree-, metric-, and graph-based approaches. Post-detection filtering by length, gap size, and manual review is standard practice. Machine-learning-based clone validation has been proposed to automate the filtering stage.

An important prior finding is that ground truth is itself unstable: presented with identical clone sets, human validators disagree substantially on what constitutes a true positive, particularly for Type-3 and Type-4 clones. This bears directly on our setting, where a false positive is not a research annoyance but a public accusation of plagiarism against a named seller.

**Gap.** This literature assumes a *fixed* corpus. It measures precision and recall at one operating point and does not model how those metrics move as a function of corpus composition. A new marketplace begins with a highly homogeneous corpus — predominantly one framework, one scaffold generator, one project layout — which is precisely the regime where inverse-document-frequency weighting has least discriminative power. No prior work characterises this degradation.

### 2.2 Marketplace trust institutions

Institution-based trust theory establishes that buyer trust in a seller community is engendered by third-party mechanisms including feedback systems, escrow services, and card guarantees, and that this trust reduces perceived risk and facilitates transactions. Subsequent work has modelled escrow provision as a business, examining whether escrow constitutes a viable model for a trusted third party under fraud pressure.

Recent work extends the analysis to a second layer of moral hazard at the platform level: because platform revenue scales with transaction volume, the platform is itself incentivised to inflate reputation signals, blurring the distinction between good-faith and bad-faith sellers — a distortion that is self-limiting only because sufficiently degraded signals collapse trade entirely.

**Gap.** Escrow appears throughout as a binary institutional feature — present or absent — or as a service with a price. Its *duration* is not treated as a design parameter, and no work in this literature considers technical verification of the traded artifact as a substitute for it. The trust literature treats the good as opaque.

### 2.3 Escrow protocols for digital goods

Cryptographic and game-theoretic escrow protocols specific to digital goods exist, including certified-delivery schemes emphasising non-repudiation evidence, and dual-deposit smart-contract protocols in which both parties post collateral and honest behaviour is shown to be the unique subgame-perfect Nash equilibrium without any third party.

**Gap.** These protocols solve *delivery* and *payment atomicity*. They assume the good's quality is verifiable by the buyer upon receipt, or treat verification as exogenous. They do not address the case where quality is contestable, where verification is performed by the platform before listing, or where the platform's ability to hold collateral is itself legally constrained.

### 2.4 Summary of positioning

| Literature | Treats the artifact as | Treats escrow as | Our departure |
|---|---|---|---|
| Clone detection | The object of study | Not considered | Corpus composition as a variable |
| Trust institutions | Opaque | Fixed binary institution | Duration as a decision variable |
| Escrow protocols | Verifiable on receipt | The object of study | Verification relocated upstream |

---

## 3. The substitution model

### 3.1 Setup

Consider a marketplace intermediating transactions between sellers and buyers of digital assets. Let:

- `q ∈ [0,1]` — the probability that a randomly listed asset is *defective*, where defective means plagiarised, non-functional, materially mis-described, or malicious. This is the base rate absent any verification.
- `r ∈ [0,1]` — **verification recall**: the probability the platform's automated pipeline flags a defective asset before listing.
- `p ∈ [0,1]` — **verification precision**: among flagged assets, the fraction genuinely defective. `1 − p` is the false-accusation rate.
- `d ≥ 0` — **escrow duration** in days: the window during which a buyer may open a dispute and funds remain frozen.
- `c(d) ∈ [0,1]` — **claim rate**: the probability that a buyer who receives a defective asset successfully claims within window `d`. Monotonically increasing and concave in `d`, saturating at some `c_max < 1` — because some buyers never notice, never bother, or discover the defect after any plausible window.

### 3.2 Buyer risk

Define buyer risk `R` as the probability that a buyer pays for a defective asset and is not made whole:

```
R(r, d) = q · (1 − r) · (1 − c(d))
```

The first factor is the base defect rate; `(1 − r)` is the fraction of defective assets that survive verification; `(1 − c(d))` is the fraction of surviving defects that go uncompensated.

The substitution is immediate: `R` is held constant along curves where `(1 − r)(1 − c(d))` is constant. Higher `r` permits lower `d` at equal risk.

### 3.3 The iso-risk frontier

For a target risk ceiling `R*`, the frontier is:

```
c(d) = 1 − R* / (q · (1 − r))
```

Two properties matter:

**Property 1 (verification sufficiency).** There exists `r* = 1 − R*/q` above which the equation has a solution at `d = 0`. Above `r*`, escrow becomes unnecessary at the target risk level. This is the threshold that determines whether a platform can operate non-custodially.

**Property 2 (escrow insufficiency).** Because `c(d) ≤ c_max < 1`, there exists `r_min = 1 − R*/(q·(1 − c_max))` below which *no* escrow duration achieves `R*`. Escrow alone cannot substitute for verification. The substitution is asymmetric.

Property 2 is the more interesting direction and, we believe, novel: it says that a marketplace with poor verification cannot buy safety with longer escrow, because a fraction of defects is never claimed regardless of window length. The existing trust literature, treating the good as opaque, cannot see this.

### 3.4 The cost overlay

The frontier tells us which `(r, d)` pairs are risk-equivalent. Choosing among them requires costs. We introduce three:

- `K_v(r)` — cost of achieving recall `r`. Sharply convex: the last decile of recall costs disproportionately, and improving recall generally costs precision.
- `K_s(d)` — seller cost of settlement delay. Approximately linear in `d`, but with a behavioural discontinuity: sellers appear to treat "paid this week" and "paid next month" as categorically different. `[TBM]`
- `K_r(d)` — platform regulatory cost, modelled as a step function: zero below some custody duration threshold, discontinuously large above it, reflecting a licensing requirement rather than a continuous compliance cost.

`K_r` being a step rather than a slope is what makes this problem interesting. A continuous cost would yield an interior optimum by standard argument. A step function means the optimal design is frequently a corner solution at `d` just below the threshold — and that whether that corner is *reachable* depends entirely on whether `r` is high enough, per Property 1.

### 3.5 False-positive cost — an asymmetry the model must carry

Verification is not free of downside. A false accusation against an honest seller has a cost that is not symmetric with a missed defect:

- A missed defect harms one buyer, is compensable, and is anonymous.
- A false accusation harms one seller, is not readily compensable, is public, and — critically — is *correlated with supply exit*.

On a marketplace with a small seller base, the second effect is not marginal. If the false-positive rate is `1 − p` and each affected seller has probability `π` of leaving, expected supply loss per listing cycle is `(1 − p) · π · N_flagged`. At early-stage scale this can be a double-digit fraction of total supply. We therefore model the platform's objective as:

```
min  K_v(r) + K_s(d) + K_r(d) + λ · (1 − p) · π
subject to  R(r, d) ≤ R*
```

with `λ` weighting supply-side attrition. The `r`–`p` tradeoff internal to the verification pipeline enters here, coupling §3 to §4.2.

---

## 4. Empirical studies required to instantiate the model

The model above is unfalsifiable without realistic values for `r`, `p`, and `q`. Two studies supply them.

### 4.1 Study A — Failure taxonomy for sandboxed functional verification

**Motivation.** Functional verification — actually building and running a submitted asset in an isolated sandbox — is attractive because it is deterministic and immune to the calibration problems of statistical detectors. Its practical value, however, depends on a quantity nobody has published: what fraction of *legitimate* assets fail to build for reasons unrelated to fraud.

If that fraction is high, functional verification is not a fraud detector. It is a penalty on honest sellers who happen to ship projects with external dependencies.

**Design.**

Sample `N = 300` publicly available project archives across three strata:
- S1: web templates (React/Vue/Next scaffolds)
- S2: backend/API projects
- S3: mobile app sources (Flutter/React Native)

Sampling frame: public repositories with a permissive licence and an explicit "template" or "starter" designation, plus, where terms permit, purchased assets from an existing commercial marketplace as a distribution check.

Each artifact is submitted to a containerised build runner under a fixed resource budget (wall-clock timeout, memory cap, no privileged capabilities, egress restricted to package registries only). Outcomes are coded independently by two annotators into:

| Code | Failure cause | Fraud-indicating? |
|---|---|---|
| F0 | Build succeeded | — |
| F1 | Missing environment variable / config file | No |
| F2 | Requires paid or private third-party credential | No |
| F3 | Requires unavailable external service at build time | No |
| F4 | Toolchain version mismatch | Ambiguous |
| F5 | Unresolvable or yanked dependency | Ambiguous |
| F6 | Source is syntactically incomplete | Yes |
| F7 | Build exceeds resource budget | Ambiguous |
| F8 | Build attempts prohibited operation (egress, privilege) | Yes |

**Primary outcome.** The false-negative rate of naive functional verification, defined as `P(fail | not fraudulent) = P(F1..F5, F7)`.

**Secondary outcomes.** Inter-annotator agreement (Cohen's κ) on the ambiguous codes; resource cost per verification (CPU-seconds, peak RSS); the marginal recall gained by adding a remediation step in which the runner supplies stub values for F1/F2 and retries.

**Decision rule stated in advance.** If `P(fail | not fraudulent) > 0.30`, naive functional verification is rejected as a gating mechanism, and the paper reports the remediation-augmented variant as the primary design. This is pre-registered to avoid retrofitting the conclusion.

### 4.2 Study B — Corpus homogeneity and boilerplate-aware clone detection

**Motivation.** Cross-seller plagiarism detection must distinguish copying from shared scaffolding. IDF-style weighting down-weights code fragments common across the corpus, which is the standard remedy. But IDF derives its discriminative power from corpus *diversity*. A new marketplace's corpus is maximally homogeneous. We hypothesise that detector precision degrades sharply below a diversity threshold, and that this threshold is measurable and generalisable.

**Diversity operationalisation.** For a corpus `C`, define framework-origin diversity as the Shannon entropy `H(C)` over the distribution of scaffold origins (detected from lockfile signatures, config fingerprints, and directory layout). A corpus of 3,000 assets all generated by the same scaffold has `H ≈ 0`; one spread evenly over 20 scaffolds has `H = log 20`.

**Design.** Construct nested corpora `C_1 ⊂ C_2 ⊂ ... ⊂ C_k` with controlled, monotonically increasing `H`, holding size constant by resampling. Into each, inject a labelled set of:
- True positives: derived plagiarism cases (whole-project copies with identifier renaming, file reordering, comment stripping, and partial refactoring) at four obfuscation levels
- Hard negatives: independent projects from the *same* scaffold, by different authors, implementing different features — the case the detector must not flag

Run the tree-similarity + IDF detector at fixed hyperparameters across all corpora.

**Primary outcome.** Precision and recall as functions of `H`. The hypothesised result is a precision curve that is low and unstable at small `H`, rising steeply through a transition region, and saturating.

**Derived artifact.** `H_min` — the diversity below which precision falls under a stated operational floor. This is the paper's actionable output: a deployment gate. Below `H_min`, the detector runs in advisory mode with mandatory human review; above it, autonomously.

**Threat.** `H_min` may be dataset-specific. Mitigation: repeat across two language ecosystems (JavaScript, Python) and report whether the transition region coincides.

### 4.3 Estimating the base rate `q`

`q` is the hardest parameter and we do not claim to measure it well. Three partial approaches, reported with their limitations rather than combined into a single figure:

1. Reported dispute rates from published marketplace transparency data, where available — a lower bound, since undetected defects do not appear.
2. Injection studies: the fraction of deliberately defective assets that survive a full pipeline, giving `1 − r` directly and `q` only under an assumed prior.
3. Expert elicitation from marketplace operators — weak, but the only source that captures unreported defects.

We report the model's sensitivity to `q` across the plausible range rather than committing to a point estimate.

---

## 5. Simulation and evaluation

With `r`, `p` from Studies A and B and `q` bounded as above:

1. **Frontier construction.** Compute the iso-risk frontier for `R* ∈ {0.01, 0.02, 0.05}` and locate `r*` (Property 1) and `r_min` (Property 2) for each.
2. **Ablation.** Disable each verification component (functional, clone, malware, licence) in turn and recompute the required `d`. This yields the marginal escrow-days bought by each component — a direct engineering ROI figure, and to our knowledge a novel way to evaluate verification pipelines.
3. **Regime sweep.** Vary `λ` (weight on seller attrition) and `π` (attrition probability per false accusation) and report where the optimum flips between high-recall/low-escrow and low-recall/high-escrow designs.
4. **Adversarial check.** A seller who knows the pipeline can target the gap between `r` and 1. Model a strategic seller choosing defect types by detection probability and report how the frontier shifts. This is where the model is most likely to be wrong, and we should say so.

---

## 6. Regulatory instantiation

The step function `K_r(d)` in §3.4 is abstract; its concrete shape is jurisdictional. We instantiate it under the emerging Vietnamese framework as a worked case, not as a general claim.

Three constraints define the step:

- Holding customer funds and disbursing to multiple sellers is characterised as payment-intermediary activity requiring a central-bank licence.
- Digital assets are recognised as property under the digital technology industry law effective 2026, but crypto-assets are not legal tender and their trading is confined to licensed venues under a pilot regime with a capital floor far beyond a startup's reach.
- Domestic bank transfer rails are irrevocable, eliminating chargeback exposure but simultaneously eliminating bank-mediated buyer recourse — which is precisely what tightens the trilemma of §1.2.

The model's prediction under these constraints: a platform achieving `r > r*` can operate at `d ≈ 0` on irrevocable rails, staying below the custody threshold, with residual risk absorbed by seller collateral rather than buyer-side escrow. A platform below `r*` cannot, and must either accept the licensing burden or accept unprotected buyers.

We note explicitly that this is a legal *characterisation for modelling purposes*, not legal advice, and that the regime is in active flux.

---

## 7. Threats to validity

**Construct.** "Defective" aggregates four distinct failure modes with different severities and different detectability. A single scalar `q` is a simplification we should defend or decompose.

**Internal.** Study B's diversity manipulation is synthetic. Real corpora do not grow by controlled resampling; they grow by seller acquisition, which is correlated with framework popularity. The measured `H_min` may not transfer to organic growth.

**External.** Both studies use publicly available repositories as a proxy for marketplace listings. Commercial listings are plausibly of higher average quality and different composition. Direction of bias unknown.

**Statistical.** `c(d)` — the claim rate as a function of window length — is asserted as concave and saturating on intuitive grounds. It is not measured. This is the model's weakest empirical joint and should be flagged prominently rather than buried.

**Ecological.** The model assumes the platform sets `d` unilaterally. In practice sellers may self-select away from platforms with long escrow, making `q` endogenous to `d`. We do not model this.

---

## 8. What this paper does not claim

- It does not claim a new clone-detection algorithm. It measures an existing family's behaviour under an unstudied condition.
- It does not claim escrow is unnecessary. Property 2 says the opposite for low-verification platforms.
- It does not claim blockchain is required. Nothing in §3 depends on it; on-chain anchoring is relevant only to evidence immutability, addressed in a companion note.
- It does not claim the Vietnamese instantiation generalises.

---

## Appendix A — Open questions the model exposes

1. Is `c(d)` even concave? If buyers cluster their inspection at day 0 and day `d−1`, it may be a step function, which changes Property 1 materially.
2. Does higher verification recall *increase* `q` by attracting sellers who would otherwise be screened out socially? A reverse-selection effect the model currently ignores.
3. Is `λ` (attrition weight) itself a function of marketplace maturity? Almost certainly yes — the same false-positive rate is survivable at 10,000 sellers and fatal at 20.

## Appendix B — Reference targets to obtain and read in full

- Pavlou & Gefen, *Building Effective Online Marketplaces with Institution-Based Trust*, Information Systems Research
- Hu et al., *Hope or Hype: On the Viability of Escrow Services as Trusted Third Parties in Online Auction Environments*, Information Systems Research
- Asgaonkar & Krishnamachari, *Solving the Buyer and Seller's Dilemma: A Dual-Deposit Escrow Smart Contract*
- Ray & Ray, *A study on secure and fair escrow services for digital commerce*
- *The evolution of trust under institutional moral hazard*, PNAS (2026)
- A machine-learning framework for code clone validation, arXiv:2005.00967
- Survey of software clone detection techniques (for the FP-filtering lineage)

Retrieve and read these before writing §2 properly. The positioning above is built from abstracts and secondary summaries and is therefore provisional.
