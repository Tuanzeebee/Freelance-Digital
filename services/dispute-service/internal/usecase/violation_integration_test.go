package usecase

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

type fakeMailer struct {
	mu       sync.Mutex
	to, body string
	fail     bool
}

func (m *fakeMailer) Send(_ context.Context, to, _, body string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.fail {
		return errors.New("dial tcp mailhog:1025: connection refused")
	}
	m.to, m.body = to, body
	return nil
}

// token is the one-time token in the last confirmation email.
func (m *fakeMailer) token() string {
	m.mu.Lock()
	defer m.mu.Unlock()
	rest := m.body[strings.Index(m.body, "token=")+len("token="):]
	return rest[:strings.IndexAny(rest, "\n ")]
}

// memLimiter counts hits per key (no window: a test runs well inside a day).
type memLimiter struct {
	mu   sync.Mutex
	hits map[string]int
}

func (l *memLimiter) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, time.Duration, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.hits[key]++
	return l.hits[key] <= limit, time.Hour, nil
}

// listedAsset seeds the asset → seller projection as asset.listed would.
func (e *env) listedAsset() (uuid.UUID, Viewer) {
	e.t.Helper()
	asset, seller := uuid.New(), Viewer{AccountID: uuid.New()}
	if err := e.cases.ApplyAssetListing(context.Background(), mustJSON(map[string]any{"event_id": uuid.NewString(),
		"asset_id": asset, "seller_id": seller.AccountID, "title": "Kit"})); err != nil {
		e.t.Fatal(err)
	}
	return asset, seller
}

func reportIn(asset uuid.UUID, reporter *uuid.UUID, ip string) ReportInput {
	return ReportInput{Reporter: reporter, ClientIP: ip, AssetID: asset, ClaimType: "copyright",
		OriginalURL: "https://example.com/original", GoodFaith: true,
		Statement: "This UI kit copies my published Figma library screen by screen."}
}

// report files a signed-in report from a fresh account.
func (e *env) report(asset uuid.UUID, ip string) (*ReportReceipt, Viewer) {
	e.t.Helper()
	v := Viewer{AccountID: uuid.New()}
	rc, err := e.reports.Submit(context.Background(), reportIn(asset, &v.AccountID, ip))
	if err != nil {
		e.t.Fatalf("report: %v", err)
	}
	return rc, v
}

// guestReport files and confirms a guest report.
func (e *env) guestReport(asset uuid.UUID, email, ip string) *ReportReceipt {
	e.t.Helper()
	in := reportIn(asset, nil, ip)
	in.Email = email
	if _, err := e.reports.Submit(context.Background(), in); err != nil {
		e.t.Fatalf("guest report: %v", err)
	}
	rc, err := e.reports.VerifyEmail(context.Background(), e.mailer.token())
	if err != nil {
		e.t.Fatalf("verify: %v", err)
	}
	return rc
}

// With one DB connection, code that asks the pool for another one while its transaction
// holds this one can never get it; a real pool deadlocks once every connection does it.
func TestReport_VerifyEmail_OneDBConnection_NoDeadlock(t *testing.T) {
	e := newEnv(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	asset, _ := e.listedAsset()
	in := reportIn(asset, nil, "203.0.113.77")
	in.Email = "one-" + uuid.NewString()[:8] + "@t.test"
	if _, err := e.reports.Submit(ctx, in); err != nil {
		t.Fatal(err)
	}
	cfg := e.pool.Config()
	cfg.MaxConns = 1
	one, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(one.Close)
	e.cases.store = repository.NewStore(one)
	if _, err := e.reports.VerifyEmail(ctx, e.mailer.token()); err != nil {
		t.Fatal(err)
	}
}

func (e *env) aiSimilarity(caseNo string, sim float64) error {
	return e.cases.ApplyViolationCheck(context.Background(), mustJSON(map[string]any{"event_id": uuid.NewString(),
		"case_id": e.get(caseNo).ID, "model_version": "sim-0", "similarity": sim,
		"matches": []any{map[string]any{"path": "screens/login.fig", "score": sim}}}))
}

func (e *env) kyc(account uuid.UUID, status string, at time.Time) {
	e.t.Helper()
	if err := e.cases.ApplyKYCReviewed(context.Background(), mustJSON(map[string]any{"account_id": account,
		"kyc_status": status, "at": at})); err != nil {
		e.t.Fatal(err)
	}
}

// checked delivers asset-worker's re-check for a violation case.
func (e *env) checked(caseNo string, facts map[string]any) {
	e.t.Helper()
	c := e.get(caseNo)
	m := map[string]any{"event_id": uuid.NewString(), "case_id": c.ID, "asset_id": c.AssetID}
	for k, v := range facts {
		m[k] = v
	}
	if err := e.cases.ApplyIntegrity(context.Background(), mustJSON(m)); err != nil {
		e.t.Fatal(err)
	}
}

// frozenCase returns a case frozen by three independent reporters.
func (e *env) frozenCase() (string, uuid.UUID) {
	e.t.Helper()
	asset, _ := e.listedAsset()
	rc, _ := e.report(asset, "203.0.113.1")
	e.report(asset, "203.0.113.2")
	e.report(asset, "203.0.113.3")
	if c := e.get(rc.CaseNo); c.FrozenUntil == nil || c.FreezeReason != FreezeManyReporters {
		e.t.Fatalf("three independent reports must freeze: %+v", c)
	}
	return rc.CaseNo, asset
}

// spec test 15: a guest's report waits for the email link; only then does it
// reach a case, once.
func TestReport_GuestUnverified_NotTriaged(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	in := reportIn(asset, nil, "198.51.100.7")
	in.Email = "Rights@Example.com"
	rc, err := e.reports.Submit(ctx, in)
	if err != nil || rc.Status != "awaiting_email_confirmation" || rc.CaseNo != "" {
		t.Fatalf("guest submit: %+v %v", rc, err)
	}
	if e.count(`SELECT count(*) FROM dispute.cases WHERE asset_id = $1`, asset) != 0 ||
		e.count(`SELECT count(*) FROM dispute.violation_reports WHERE asset_id = $1 AND case_id IS NULL`, asset) != 1 {
		t.Fatal("an unconfirmed guest report must not reach triage")
	}
	if e.mailer.to != "rights@example.com" || !strings.Contains(e.mailer.body, "https://web.test/reports/verify?token=") {
		t.Fatalf("mail to %q: %q", e.mailer.to, e.mailer.body)
	}
	if e.count(`SELECT count(*) FROM dispute.violation_reports WHERE asset_id = $1
		AND position(convert_to('rights@example.com', 'UTF8') in reporter_email_enc) = 0
		AND verify_token_hash IS NOT NULL`, asset) != 1 {
		t.Fatal("the email is stored sealed, the token only as a hash")
	}
	token := e.mailer.token()
	for _, bad := range []string{"", "nope", strings.Repeat("A", 43)} {
		if _, err := e.reports.VerifyEmail(ctx, bad); !errors.Is(err, ErrNotFound) {
			t.Fatalf("token %q: %v", bad, err)
		}
	}
	e.reports.now = at(25 * time.Hour)
	if _, err := e.reports.VerifyEmail(ctx, token); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expired link: %v", err)
	}
	e.reports.now = time.Now
	rc, err = e.reports.VerifyEmail(ctx, token)
	if err != nil || rc.Status != "received" || !strings.HasPrefix(rc.CaseNo, "VIO-") {
		t.Fatalf("verify: %+v %v", rc, err)
	}
	if _, err := e.reports.VerifyEmail(ctx, token); !errors.Is(err, ErrNotFound) {
		t.Fatalf("the link is single-use: %v", err)
	}
	c := e.get(rc.CaseNo)
	if c.Status != entity.StatusAnalyzing || c.OpenerID != nil || e.count(`SELECT count(*) FROM dispute.violation_reports
		WHERE case_id = $1 AND email_verified_at IS NOT NULL AND verify_token_hash IS NULL`, c.ID) != 1 {
		t.Fatalf("case: %+v", c)
	}
	e.mailer.fail = true
	if _, err := e.reports.Submit(ctx, in); !errors.Is(err, ErrMailUnavailable) {
		t.Fatalf("mail down: %v", err)
	}
}

// spec test 16: a second report for the asset joins the open case.
func TestReport_SecondReport_MergesIntoCase(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, seller := e.listedAsset()
	rc1, r1 := e.report(asset, "203.0.113.10")
	rc2, r2 := e.report(asset, "203.0.113.11")
	if rc1.CaseNo != rc2.CaseNo || rc1.Status != "received" {
		t.Fatalf("two cases: %s %s", rc1.CaseNo, rc2.CaseNo)
	}
	c := e.get(rc1.CaseNo)
	if c.Kind != entity.KindViolation || c.Status != entity.StatusAnalyzing || c.SellerID != seller.AccountID ||
		*c.OpenerID != r1.AccountID || c.Category != "copyright" || c.FrozenUntil != nil {
		t.Fatalf("case: %+v", c)
	}
	if e.count(`SELECT count(*) FROM dispute.cases WHERE asset_id = $1`, asset) != 1 ||
		e.count(`SELECT count(*) FROM dispute.violation_reports WHERE case_id = $1`, c.ID) != 2 ||
		e.count(`SELECT count(*) FROM dispute.case_events WHERE case_id = $1 AND action = 'report_merged'`, c.ID) != 1 {
		t.Fatal("the second report must merge")
	}
	if len(e.outbox(rc1.CaseNo, TopicViolationReported)) != 1 {
		t.Fatal("violation.reported once per case")
	}
	if ev := e.outbox(rc1.CaseNo, TopicAnalysisRequested); len(ev) != 1 || ev[0]["kind"] != "violation" {
		t.Fatalf("analysis requested once: %+v", ev)
	}
	e.chainIntact(rc1.CaseNo)
	det, err := e.cases.Detail(ctx, r2, rc1.CaseNo)
	if err != nil || det.Role != roleReporter || len(det.Reports) != 2 || det.Analyses != nil {
		t.Fatalf("reporter view: %+v %v", det, err)
	}
	if cs, _ := e.cases.Mine(ctx, r2, nil); len(cs) != 1 || cs[0].CaseNo != rc1.CaseNo {
		t.Fatalf("reporter's cases: %+v", cs)
	}
	if det, err := e.cases.Detail(ctx, seller, rc1.CaseNo); err != nil || det.Role != roleSeller {
		t.Fatalf("seller view: %v", err)
	}
	if _, err := e.cases.Detail(ctx, Viewer{AccountID: uuid.New()}, rc1.CaseNo); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider: %v", err)
	}
	if _, err := e.cases.PostMessage(ctx, r2, rc1.CaseNo, "Here is the original on Behance, published 2025."); err != nil {
		t.Fatalf("reporter message: %v", err)
	}
}

// spec test 17: an ordinary report (no KYC holder, low similarity, few
// independent voices) leaves the asset on sale.
func TestReport_Ordinary_NoFreeze(t *testing.T) {
	e := newEnv(t)
	asset, _ := e.listedAsset()
	rc, _ := e.report(asset, "192.0.2.1")
	if err := e.aiSimilarity(rc.CaseNo, 0.6); err != nil {
		t.Fatal(err)
	}
	e.report(asset, "192.0.2.1") // same network: not independent
	e.report(asset, "192.0.2.1")
	e.report(asset, "192.0.2.2")
	if err := e.aiSimilarity(rc.CaseNo, 0.99); err != nil { // high, but nobody KYC'd claims the rights
		t.Fatal(err)
	}
	c := e.get(rc.CaseNo)
	if c.FrozenUntil != nil || c.FrozenAt != nil || len(e.outbox(rc.CaseNo, TopicViolationFrozen)) != 0 {
		t.Fatalf("ordinary reports must not freeze: %+v", c)
	}
	if c.Status != entity.StatusAnalyzing {
		t.Fatalf("an AI check never moves the case: %s", c.Status)
	}
}

// spec test 18: a KYC'd rights holder + similarity ≥ 0.95 freezes the asset
// (so do three independent reports, or a malware hit); freezing moves nothing.
func TestReport_Freeze_Grounds(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	holder := Viewer{AccountID: uuid.New()}
	e.kyc(holder.AccountID, "approved", time.Now())
	e.kyc(holder.AccountID, "rejected", time.Now().Add(-time.Hour)) // late, older review: ignored
	in := reportIn(asset, &holder.AccountID, "192.0.2.50")
	in.IsRightsHolder = true
	rc, err := e.reports.Submit(ctx, in)
	if err != nil || e.get(rc.CaseNo).FrozenUntil != nil {
		t.Fatalf("no similarity yet, no freeze: %v", err)
	}
	before := time.Now()
	if err := e.aiSimilarity(rc.CaseNo, 0.97); err != nil {
		t.Fatal(err)
	}
	c := e.get(rc.CaseNo)
	if c.FrozenUntil == nil || c.FreezeReason != FreezeRightsHolder || c.FrozenUntil.Before(before.Add(7*24*time.Hour-time.Minute)) {
		t.Fatalf("rights holder freeze: %+v", c)
	}
	if c.Status != entity.StatusAnalyzing || e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1`, c.ID) != 0 {
		t.Fatalf("a freeze decides nothing: %s", c.Status)
	}
	ev := e.outbox(rc.CaseNo, TopicViolationFrozen)
	if len(ev) != 1 || ev[0]["reason"] != FreezeRightsHolder || ev[0]["frozen_until"] == nil || ev[0]["asset_id"] != asset.String() {
		t.Fatalf("violation.frozen: %+v", ev)
	}
	e.report(asset, "192.0.2.51")
	if len(e.outbox(rc.CaseNo, TopicViolationFrozen)) != 1 {
		t.Fatal("already frozen: no second freeze")
	}
	e.chainIntact(rc.CaseNo)

	e.frozenCase() // three independent reporters

	asset3, _ := e.listedAsset()
	rc3, _ := e.report(asset3, "192.0.2.60")
	e.checked(rc3.CaseNo, map[string]any{"available": true, "decrypt_ok": true, "archive_ok": true, "hash_matches": true,
		"scan_ok": true, "malware": true, "signature": "Eicar-Test-Signature"})
	c3 := e.get(rc3.CaseNo)
	if c3.FreezeReason != FreezeMalware || c3.Status != entity.StatusInReview ||
		e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1`, c3.ID) != 0 ||
		e.count(`SELECT count(*) FROM dispute.analyses WHERE case_id = $1 AND recommendation = 'confirm_violation'`, c3.ID) != 1 {
		t.Fatalf("malware: %+v", c3)
	}
}

// spec test 19: a freeze nobody ruled on within 7 days lifts itself and
// alerts admins; the case never freezes again.
func TestFreeze_Expired_UnfreezesAndEscalates(t *testing.T) {
	e := newEnv(t)
	no, asset := e.frozenCase()
	e.cases.now = at(7*24*time.Hour + time.Minute)
	for i := 0; i < 20 && e.get(no).FrozenUntil != nil; i++ {
		if _, err := e.cases.AdvanceDue(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	e.cases.now = time.Now
	c := e.get(no)
	if c.FrozenUntil != nil || c.FrozenAt == nil || c.EscalatedAt == nil {
		t.Fatalf("expired freeze: %+v", c)
	}
	if ev := e.outbox(no, TopicViolationUnfrozen); len(ev) != 1 || ev[0]["reason"] != "freeze_expired" {
		t.Fatalf("violation.unfrozen: %+v", ev)
	}
	if ev := e.outbox(no, TopicDisputeEscalated); len(ev) != 1 || ev[0]["reason"] != "freeze_expired" {
		t.Fatalf("dispute.escalated: %+v", ev)
	}
	e.report(asset, "203.0.113.4")
	if e.get(no).FrozenUntil != nil || len(e.outbox(no, TopicViolationFrozen)) != 1 {
		t.Fatal("a case freezes at most once")
	}
	e.chainIntact(no)
}

// spec test 20: rejecting with bad faith strikes those reporters (account or
// guest email) and lifts the freeze.
func TestDecideViolation_RejectBadFaith_StrikesAndUnfreezes(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	g := e.guestReport(asset, "troll-"+uuid.NewString()[:8]+"@example.net", "198.51.100.1")
	_, r2 := e.report(asset, "198.51.100.2")
	e.report(asset, "198.51.100.3")
	no := g.CaseNo
	if e.get(no).FrozenUntil == nil {
		t.Fatal("setup: frozen")
	}
	e.checked(no, intactFacts) // → IN_REVIEW
	mod := staff(true)
	if _, err := e.cases.Claim(ctx, mod, no); err != nil {
		t.Fatal(err)
	}
	det, _ := e.cases.Detail(ctx, mod, no)
	var guestID, r2ID uuid.UUID
	for _, r := range det.Reports {
		switch {
		case r.ReporterID == nil:
			guestID = r.ID
		case *r.ReporterID == r2.AccountID:
			r2ID = r.ID
		}
	}
	if _, err := e.cases.DecideViolation(ctx, mod, no, outcomeConfirmViolation, reason60, []uuid.UUID{guestID}); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad faith on a confirmation: %v", err)
	}
	if _, err := e.cases.DecideViolation(ctx, mod, no, outcomeRejectViolation, reason60, []uuid.UUID{uuid.New()}); !errors.Is(err, ErrValidation) {
		t.Fatalf("foreign report id: %v", err)
	}
	c, err := e.cases.DecideViolation(ctx, mod, no, outcomeRejectViolation, reason60, []uuid.UUID{guestID, r2ID, guestID})
	if err != nil || c.Status != entity.StatusRejected || c.FrozenUntil != nil {
		t.Fatalf("reject: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.strikes WHERE case_id = $1 AND subject = 'reporter_bad_faith'
		AND ((account_id = $2 AND email_hash IS NULL) OR (account_id IS NULL AND email_hash IS NOT NULL))`, c.ID, r2.AccountID) != 2 ||
		e.count(`SELECT count(*) FROM dispute.violation_reports WHERE case_id = $1 AND bad_faith_at IS NOT NULL`, c.ID) != 2 {
		t.Fatal("both bad-faith reporters struck, the third not")
	}
	if ev := e.outbox(no, TopicViolationUnfrozen); len(ev) != 1 || ev[0]["reason"] != "rejected" {
		t.Fatalf("violation.unfrozen: %+v", ev)
	}
	if ev := e.outbox(no, TopicViolationRejected); len(ev) != 1 || ev[0]["outcome"] != outcomeRejectViolation {
		t.Fatalf("violation.rejected: %+v", ev)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND outcome = 'reject_violation'
		AND decided_by = $2`, c.ID, mod.AccountID) != 1 {
		t.Fatal("decision recorded")
	}
	e.chainIntact(no)
	// A new report on the asset opens a fresh case (the rejected one is done).
	if rc, _ := e.report(asset, "198.51.100.9"); rc.CaseNo == no {
		t.Fatal("a rejected case takes no more reports")
	}
}

// spec §7.2: a reporter with 3 active bad-faith strikes no longer triggers a freeze.
func TestFreeze_ReporterWithThreeStrikes_Ignored(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	holder := Viewer{AccountID: uuid.New()}
	e.kyc(holder.AccountID, "approved", time.Now())
	for i := 0; i < 3; i++ {
		asset, _ := e.listedAsset()
		rc, _ := e.report(asset, "192.0.2.70")
		if _, err := e.pool.Exec(ctx, `INSERT INTO dispute.strikes (id, account_id, subject, case_id, severity, expires_at)
			VALUES (gen_random_uuid(), $1, 'reporter_bad_faith', $2, 1, now() + interval '1 year')`,
			holder.AccountID, e.get(rc.CaseNo).ID); err != nil {
			t.Fatal(err)
		}
	}
	asset, _ := e.listedAsset()
	in := reportIn(asset, &holder.AccountID, "192.0.2.71")
	in.IsRightsHolder = true
	rc, err := e.reports.Submit(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	if err := e.aiSimilarity(rc.CaseNo, 0.99); err != nil {
		t.Fatal(err)
	}
	if e.get(rc.CaseNo).FrozenUntil != nil {
		t.Fatal("a reporter with 3 bad-faith strikes must not freeze assets")
	}
}

func TestDecideViolation_Confirm_WaitsForAdmin(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	rc, _ := e.report(asset, "192.0.2.80")
	e.checked(rc.CaseNo, intactFacts)
	mod := staff(true)
	if _, err := e.cases.DecideViolation(ctx, mod, rc.CaseNo, outcomeConfirmViolation, reason60, nil); !errors.Is(err, ErrNotClaimed) {
		t.Fatalf("unclaimed: %v", err)
	}
	_, _ = e.cases.Claim(ctx, mod, rc.CaseNo)
	if _, err := e.cases.Decide(ctx, mod, rc.CaseNo, outcomeFavorBuyer, reason60); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("dispute outcomes do not apply to reports: %v", err)
	}
	if _, err := e.cases.DecideViolation(ctx, mod, rc.CaseNo, "remove_asset", reason60, nil); !errors.Is(err, ErrValidation) {
		t.Fatalf("outcome: %v", err)
	}
	c, err := e.cases.DecideViolation(ctx, mod, rc.CaseNo, outcomeConfirmViolation, reason60, nil)
	if err != nil || c.Status != entity.StatusConfirmed || c.SLADueAt != nil {
		t.Fatalf("confirm: %+v %v", c, err)
	}
	q, err := e.cases.Queue(ctx, staff(false), string(entity.StatusConfirmed), string(entity.KindViolation))
	found := false
	for _, k := range q {
		found = found || k.CaseNo == rc.CaseNo
	}
	if err != nil || !found {
		t.Fatalf("admins find confirmed reports in the queue: %v", err)
	}
	d := e.review("VND", "150000") // an order dispute cannot take a violation outcome
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	if _, err := e.cases.DecideViolation(ctx, mod, d.caseNo, outcomeRejectViolation, reason60, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("violation outcome on a dispute: %v", err)
	}
}

// §10: staff who reported a case are its reporter, never its reviewer.
func TestViolation_StaffWhoReported_CannotReview(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	mod := staff(true)
	rc, err := e.reports.Submit(ctx, reportIn(asset, &mod.AccountID, "192.0.2.90"))
	if err != nil {
		t.Fatal(err)
	}
	e.checked(rc.CaseNo, intactFacts)
	if _, err := e.cases.Claim(ctx, mod, rc.CaseNo); !errors.Is(err, ErrForbidden) {
		t.Fatalf("reporter claiming: %v", err)
	}
	q, _ := e.cases.Queue(ctx, mod, "", string(entity.KindViolation))
	for _, k := range q {
		if k.CaseNo == rc.CaseNo {
			t.Fatal("a case the moderator reported is not in their queue")
		}
	}
	if det, err := e.cases.Detail(ctx, mod, rc.CaseNo); err != nil || det.Role != roleReporter || det.Analyses != nil {
		t.Fatalf("reporter, not staff: %+v %v", det, err)
	}
}

func TestReport_Guards(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, seller := e.listedAsset()
	if _, err := e.reports.Submit(ctx, reportIn(asset, &seller.AccountID, "192.0.2.100")); !errors.Is(err, ErrForbidden) {
		t.Fatalf("own asset: %v", err)
	}
	if _, err := e.reports.Submit(ctx, reportIn(uuid.New(), nil, "192.0.2.100")); !errors.Is(err, ErrValidation) {
		t.Fatalf("guest without email: %v", err)
	}
	unknown := reportIn(uuid.New(), &seller.AccountID, "192.0.2.100")
	if _, err := e.reports.Submit(ctx, unknown); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown asset: %v", err)
	}
	buyer, order := uuid.New(), uuid.New()
	p := mustJSON(map[string]any{"event_id": uuid.NewString(), "order_id": order, "buyer_id": buyer,
		"seller_id": seller.AccountID, "asset_id": asset, "currency": "VND", "amount": "90000",
		"reason": "Files missing", "category": "missing_files"})
	if err := e.cases.OpenFromEscrow(ctx, p); err != nil {
		t.Fatal(err)
	}
	if _, err := e.reports.Submit(ctx, reportIn(asset, &buyer, "192.0.2.100")); !errors.Is(err, ErrUseDispute) {
		t.Fatalf("buyer with an open dispute: %v", err)
	}
	for name, mut := range map[string]func(*ReportInput){
		"short statement": func(in *ReportInput) { in.Statement = "  copied  " },
		"claim type":      func(in *ReportInput) { in.ClaimType = "dislike" },
		"good faith":      func(in *ReportInput) { in.GoodFaith = false },
		"url scheme":      func(in *ReportInput) { in.OriginalURL = "javascript:alert(1)" },
		"guest email":     func(in *ReportInput) { in.Reporter, in.Email = nil, "a@b.c\r\nBcc: x@y.z" },
		"email display":   func(in *ReportInput) { in.Reporter, in.Email = nil, "Eve <eve@example.com>" },
	} {
		in := reportIn(asset, ptr(uuid.New()), "192.0.2.100")
		mut(&in)
		if _, err := e.reports.Submit(ctx, in); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: %v", name, err)
		}
	}
	e.reports.limiter = &memLimiter{hits: map[string]int{}}
	who := uuid.New()
	for i := 0; i < 3; i++ {
		if _, err := e.reports.Submit(ctx, reportIn(asset, &who, "192.0.2.101")); err != nil {
			t.Fatalf("report %d: %v", i, err)
		}
	}
	if _, err := e.reports.Submit(ctx, reportIn(asset, &who, "192.0.2.102")); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("4th report of the day (account): %v", err)
	}
	if _, err := e.reports.Submit(ctx, reportIn(asset, ptr(uuid.New()), "192.0.2.101")); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("4th report of the day (IP): %v", err)
	}
}

func TestRequestInfo_AnswerOrTimeout(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, seller := e.listedAsset()
	rc, reporter := e.report(asset, "192.0.2.110")
	no := rc.CaseNo
	e.checked(no, intactFacts)
	mod := staff(true)
	_, _ = e.cases.Claim(ctx, mod, no)
	if _, err := e.cases.RequestInfo(ctx, mod, no, "buyer", "Please explain."); !errors.Is(err, ErrValidation) {
		t.Fatalf("party: %v", err)
	}
	c, err := e.cases.RequestInfo(ctx, mod, no, roleSeller, "Please show the source files you designed this from.")
	if err != nil || c.Status != entity.StatusAwaitingInfo || c.AwaitingParty != roleSeller ||
		c.SLADueAt.Sub(c.UpdatedAt) != 5*24*time.Hour {
		t.Fatalf("request info: %+v %v", c, err)
	}
	if _, err := e.cases.PostMessage(ctx, reporter, no, "I can add more screenshots if needed."); err != nil ||
		e.get(no).Status != entity.StatusAwaitingInfo {
		t.Fatalf("only the asked party answers: %v", err)
	}
	if _, err := e.cases.PostMessage(ctx, seller, no, "My Figma history is attached as evidence."); err != nil {
		t.Fatal(err)
	}
	if c := e.get(no); c.Status != entity.StatusInReview || c.AwaitingParty != "" {
		t.Fatalf("answered: %+v", c)
	}
	if _, err := e.cases.RequestInfo(ctx, mod, no, roleReporter, "When did you first publish the original?"); err != nil {
		t.Fatal(err)
	}
	e.advanceUntil(no, 5*24*time.Hour+time.Minute, entity.StatusInReview)
	if e.count(`SELECT count(*) FROM dispute.case_events WHERE case_id = $1 AND action = 'info_timeout'`, e.get(no).ID) != 1 {
		t.Fatal("timeout recorded")
	}
	e.chainIntact(no)

	asset2, _ := e.listedAsset()
	g := e.guestReport(asset2, "guest@example.org", "192.0.2.111")
	e.checked(g.CaseNo, intactFacts)
	_, _ = e.cases.Claim(ctx, mod, g.CaseNo)
	if _, err := e.cases.RequestInfo(ctx, mod, g.CaseNo, roleReporter, "Who are you?"); !errors.Is(err, ErrValidation) {
		t.Fatalf("guest reporters cannot be asked: %v", err)
	}
	d := e.review("VND", "150000")
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	if _, err := e.cases.RequestInfo(ctx, mod, d.caseNo, roleSeller, "Explain."); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("disputes have no AWAITING_INFO: %v", err)
	}
}

func TestViolationConsumers_Validation(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	rc, _ := e.report(asset, "192.0.2.120")
	id := e.get(rc.CaseNo).ID
	d := e.open()
	for name, bad := range map[string][]byte{
		"json":        []byte(`{`),
		"no model":    mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": id, "similarity": 0.5}),
		"similarity":  mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": id, "model_version": "m", "similarity": 1.5}),
		"missing sim": mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": id, "model_version": "m"}),
		"rec":         mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": id, "model_version": "m", "similarity": 0.5, "recommendation": "favor_buyer"}),
		"unknown":     mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": uuid.New(), "model_version": "m", "similarity": 0.5}),
		"dispute":     mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": e.get(d.caseNo).ID, "model_version": "m", "similarity": 0.5}),
	} {
		if err := e.cases.ApplyViolationCheck(ctx, bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("ai.violation_checked %s: %v", name, err)
		}
	}
	same := mustJSON(map[string]any{"event_id": uuid.NewString(), "case_id": id, "model_version": "m", "similarity": 0.4})
	_ = e.cases.ApplyViolationCheck(ctx, same)
	_ = e.cases.ApplyViolationCheck(ctx, same)
	if e.count(`SELECT count(*) FROM dispute.analyses WHERE case_id = $1 AND source = 'ai'`, id) != 1 {
		t.Fatal("redelivery stored twice")
	}
	for name, bad := range map[string][]byte{"json": []byte(`[`), "ids": mustJSON(map[string]any{"asset_id": "x", "seller_id": uuid.New()})} {
		if err := e.cases.ApplyAssetListing(ctx, bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("asset listing %s: %v", name, err)
		}
	}
	for name, bad := range map[string][]byte{"no at": mustJSON(map[string]any{"account_id": uuid.New(), "kyc_status": "approved"}),
		"id": mustJSON(map[string]any{"account_id": "x", "kyc_status": "approved", "at": time.Now()})} {
		if err := e.cases.ApplyKYCReviewed(ctx, bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("kyc %s: %v", name, err)
		}
	}
}

type brokenLimiter struct{}

func (brokenLimiter) Allow(context.Context, string, int, time.Duration) (bool, time.Duration, error) {
	return false, 0, errors.New("redis: connection refused")
}

// Signals arriving after triage are recorded; they may still freeze an open
// report, never a finished one, and never move it.
func TestViolation_LateSignals_RecordedOnly(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	asset, _ := e.listedAsset()
	rc, _ := e.report(asset, "192.0.2.130")
	no := rc.CaseNo
	e.checked(no, intactFacts) // → IN_REVIEW
	e.checked(no, map[string]any{"available": true, "decrypt_ok": true, "archive_ok": true, "hash_matches": true,
		"scan_ok": true, "malware": true, "signature": "Eicar-Test-Signature"})
	if c := e.get(no); c.Status != entity.StatusInReview || c.FreezeReason != FreezeMalware {
		t.Fatalf("late malware hit: %+v", c)
	}
	asset2, _ := e.listedAsset()
	rc2, _ := e.report(asset2, "192.0.2.131")
	e.checked(rc2.CaseNo, intactFacts)
	boss := Viewer{AccountID: uuid.New(), Admin: true, SuperAdmin: true}
	_, _ = e.cases.Claim(ctx, boss, rc2.CaseNo)
	if c, err := e.cases.DecideViolation(ctx, boss, rc2.CaseNo, outcomeRejectViolation, reason60, nil); err != nil ||
		c.Status != entity.StatusRejected || len(e.outbox(rc2.CaseNo, TopicViolationUnfrozen)) != 0 {
		t.Fatalf("reject unfrozen case: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND decided_via = 'superadmin'`, e.get(rc2.CaseNo).ID) != 1 {
		t.Fatal("super admin ruling recorded as superadmin")
	}
	if err := e.aiSimilarity(rc2.CaseNo, 1); err != nil || e.get(rc2.CaseNo).FrozenAt != nil {
		t.Fatalf("a rejected report never freezes: %v", err)
	}
	e.reports.limiter = brokenLimiter{}
	if _, err := e.reports.Submit(ctx, reportIn(asset2, ptr(uuid.New()), "192.0.2.132")); err != nil {
		t.Fatalf("limiter outage fails open: %v", err)
	}
}

// Two first reports racing for one asset still make one case.
func TestReport_ConcurrentFirstReports_OneCase(t *testing.T) {
	e := newEnv(t)
	asset, _ := e.listedAsset()
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := e.reports.Submit(context.Background(), reportIn(asset, ptr(uuid.New()), "192.0.2.140"))
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	if n := e.count(`SELECT count(*) FROM dispute.cases WHERE asset_id = $1`, asset); n != 1 {
		t.Fatalf("%d cases for one asset", n)
	}
	if n := e.count(`SELECT count(*) FROM dispute.violation_reports WHERE asset_id = $1 AND case_id IS NOT NULL`, asset); n != 8 {
		t.Fatalf("%d of 8 reports attached", n)
	}
}
