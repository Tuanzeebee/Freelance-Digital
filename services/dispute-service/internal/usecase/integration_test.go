package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/storage"
)

// Integration tests run the usecases against a real, migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/usecase/
//
// Skipped without it. Every test uses fresh random ids, so they share a DB.

type env struct {
	t        *testing.T
	pool     *pgxpool.Pool
	store    *repository.Store
	cases    *CaseUsecase
	evidence *EvidenceUsecase
	blob     *fakeBlob
	scanner  *fakeScanner
	reports  *ReportUsecase
	mailer   *fakeMailer
}

func newEnv(t *testing.T) *env {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	store := repository.NewStore(pool)
	blob, sc, mailer := &fakeBlob{objs: map[string][]byte{}}, &fakeScanner{}, &fakeMailer{}
	cases := NewCaseUsecase(store, CaseSettings{ResponseWindow: 72 * time.Hour, AnalysisTimeout: 30 * time.Minute,
		ReviewSLA: 48 * time.Hour, AppealWindow: 7 * 24 * time.Hour, ClaimTTL: 2 * time.Hour,
		ModeratorMaxVND: big.NewInt(2_000_000), FreezeMax: 7 * 24 * time.Hour, InfoWindow: 5 * 24 * time.Hour,
		StrikeTTL: 365 * 24 * time.Hour, TierStrikes: 2, SuspendStrikes: 5, Domains: testDomains})
	return &env{t: t, pool: pool, store: store, blob: blob, scanner: sc, cases: cases, mailer: mailer,
		reports: NewReportUsecase(cases, mailer, nil, ReportSettings{DataKey: bytes.Repeat([]byte{9}, 32),
			VerifyTTL: 24 * time.Hour, PerDay: 3, PublicWebURL: "https://web.test/"}),
		evidence: NewEvidenceUsecase(store, blob, sc, EvidenceSettings{StagingBucket: "stg", EvidenceBucket: "evd",
			MaxBytes: 1 << 20, MaxFiles: 2, UploadTTL: 15 * time.Minute, DataKey: bytes.Repeat([]byte{9}, 32)})}
}

type fakeBlob struct {
	mu   sync.Mutex
	objs map[string][]byte
}

func (b *fakeBlob) PresignPut(_ context.Context, bucket, key string, _ time.Duration) (string, error) {
	return "https://minio.test/" + bucket + "/" + key + "?X-Amz-Signature=x", nil
}

func (b *fakeBlob) Get(_ context.Context, bucket, key string, max int64) ([]byte, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	d, ok := b.objs[bucket+"/"+key]
	if !ok {
		return nil, storage.ErrNotFound
	}
	if int64(len(d)) > max {
		d = d[:max+1]
	}
	return d, nil
}

func (b *fakeBlob) Put(_ context.Context, bucket, key string, data []byte) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.objs[bucket+"/"+key] = append([]byte(nil), data...)
	return nil
}

func (b *fakeBlob) Remove(_ context.Context, bucket, key string) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	delete(b.objs, bucket+"/"+key)
	return nil
}

// fakeScanner flags anything containing "EICAR"; down simulates clamd outage.
type fakeScanner struct{ down bool }

func (s *fakeScanner) Scan(_ context.Context, r io.Reader) (filescan.Result, error) {
	if s.down {
		return filescan.Result{}, errors.New("dial tcp clamav:3310: connection refused")
	}
	b, _ := io.ReadAll(r)
	if bytes.Contains(b, []byte("EICAR")) {
		return filescan.Result{Infected: true, Signature: "Eicar-Test-Signature"}, nil
	}
	return filescan.Result{}, nil
}

// dispute is one opened order dispute and its parties.
type dispute struct {
	caseNo  string
	orderID uuid.UUID
	buyer   Viewer
	seller  Viewer
}

func disputedPayload(eventID string, orderID, buyer, seller uuid.UUID, currency, amount, category string) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": eventID, "schema_version": 1, "order_id": orderID,
		"buyer_id": buyer, "seller_id": seller, "asset_id": uuid.New(), "payment_rail": "FIAT_QR",
		"currency": currency, "amount": amount, "reason": "The archive does not build: src/ is missing",
		"category": category, "occurred_at": time.Now().UTC()})
	return b
}

// open publishes escrow.disputed for a fresh 150.000 VND order and returns the case.
func (e *env) open() dispute { return e.openWith("VND", "150000") }

func (e *env) openWith(currency, amount string) dispute {
	e.t.Helper()
	d := dispute{orderID: uuid.New(), buyer: Viewer{AccountID: uuid.New()}, seller: Viewer{AccountID: uuid.New()}}
	if err := e.cases.OpenFromEscrow(context.Background(), disputedPayload(uuid.NewString(), d.orderID,
		d.buyer.AccountID, d.seller.AccountID, currency, amount, "not_working")); err != nil {
		e.t.Fatalf("open: %v", err)
	}
	cs, err := e.cases.Mine(context.Background(), d.buyer, &d.orderID)
	if err != nil || len(cs) != 1 {
		e.t.Fatalf("case for order: %v %d", err, len(cs))
	}
	d.caseNo = cs[0].CaseNo
	return d
}

func (e *env) get(caseNo string) *entity.Case {
	e.t.Helper()
	c, err := e.store.CaseByNo(context.Background(), caseNo)
	if err != nil {
		e.t.Fatal(err)
	}
	return c
}

func (e *env) count(sql string, args ...any) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

// outbox returns the payloads enqueued under key for a case.
func (e *env) outbox(caseNo, key string) []map[string]any {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT payload FROM dispute.outbox
		WHERE routing_key = $1 AND payload->>'case_no' = $2 ORDER BY seq`, key, caseNo)
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	var out []map[string]any
	for rows.Next() {
		var m map[string]any
		if err := rows.Scan(&m); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, m)
	}
	return out
}

func (e *env) chainIntact(caseNo string) {
	e.t.Helper()
	evs, err := e.store.Events(context.Background(), e.get(caseNo).ID)
	if err != nil {
		e.t.Fatal(err)
	}
	if i := VerifyChain(evs); i != -1 || len(evs) == 0 {
		e.t.Fatalf("chain broken at %d (%d events)", i, len(evs))
	}
}

// spec test 1: escrow froze the order → case AWAITING_SELLER with a 72h deadline.
func TestOpenFromEscrow_CreatesAwaitingSellerCase(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	c := e.get(d.caseNo)
	if c.Status != entity.StatusAwaitingSeller || c.Kind != entity.KindOrderDispute || *c.OrderID != d.orderID ||
		c.Amount.String() != "150000" || c.Currency != "VND" || c.PolicyVersion != "v1-draft" || c.Category != "not_working" {
		t.Fatalf("case: %+v", c)
	}
	if !strings.HasPrefix(d.caseNo, "DSP-") || c.SLADueAt == nil ||
		c.SLADueAt.Sub(c.CreatedAt) != 72*time.Hour {
		t.Fatalf("case_no %s due %v", d.caseNo, c.SLADueAt)
	}
	det, err := e.cases.Detail(context.Background(), d.buyer, d.caseNo)
	if err != nil || len(det.Messages) != 1 || det.Messages[0].Party != "buyer" || det.Role != "buyer" {
		t.Fatalf("detail: %+v %v", det, err)
	}
	if ev := e.outbox(d.caseNo, TopicDisputeOpened); len(ev) != 1 || ev[0]["order_id"] != d.orderID.String() {
		t.Fatalf("dispute.opened: %+v", ev)
	}
	e.chainIntact(d.caseNo)
}

// Wallet-rail amounts exceed int64: money stays exact end to end.
func TestOpenFromEscrow_WeiAmount_Exact(t *testing.T) {
	e := newEnv(t)
	order, buyer := uuid.New(), uuid.New()
	wei := "1234567890123456789012345"
	if err := e.cases.OpenFromEscrow(context.Background(), disputedPayload(uuid.NewString(), order, buyer, uuid.New(),
		"AVAX_WEI", wei, "malware")); err != nil {
		t.Fatal(err)
	}
	cs, _ := e.cases.Mine(context.Background(), Viewer{AccountID: buyer}, &order)
	if len(cs) != 1 || cs[0].Amount.String() != wei || cs[0].Currency != "AVAX_WEI" {
		t.Fatalf("wei case: %+v", cs)
	}
}

// spec test 3: redelivery or a second event for an open order creates nothing.
func TestOpenFromEscrow_RedeliveryAndSecondOpen_NoDuplicate(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	order, buyer, seller := uuid.New(), uuid.New(), uuid.New()
	msg := disputedPayload(uuid.NewString(), order, buyer, seller, "VND", "150000", "other")
	if err := e.cases.OpenFromEscrow(ctx, msg); err != nil {
		t.Fatal(err)
	}
	if err := e.cases.OpenFromEscrow(ctx, msg); err != nil {
		t.Fatalf("redelivery must be a silent no-op: %v", err)
	}
	again := disputedPayload(uuid.NewString(), order, buyer, seller, "VND", "150000", "other")
	if err := e.cases.OpenFromEscrow(ctx, again); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("second open case for the order: %v", err)
	}
	if n := e.count(`SELECT count(*) FROM dispute.cases WHERE order_id = $1`, order); n != 1 {
		t.Fatalf("%d cases for one order", n)
	}
	for name, bad := range map[string][]byte{
		"json":     []byte(`{`),
		"ids":      []byte(`{"event_id":"x","order_id":"nope"}`),
		"amount":   disputedPayload(uuid.NewString(), uuid.New(), buyer, seller, "VND", "-5", "other"),
		"currency": disputedPayload(uuid.NewString(), uuid.New(), buyer, seller, "USD", "5", "other"),
		"category": disputedPayload(uuid.NewString(), uuid.New(), buyer, seller, "VND", "5", "vibes"),
	} {
		if err := e.cases.OpenFromEscrow(ctx, bad); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: want permanent, got %v", name, err)
		}
	}
}

// spec test 4 (M06 side): outsiders see nothing; each action belongs to one party.
func TestCase_RolesEnforced(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	stranger := Viewer{AccountID: uuid.New()}
	if _, err := e.cases.Detail(ctx, stranger, d.caseNo); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger detail: %v", err)
	}
	if _, err := e.cases.PostMessage(ctx, stranger, d.caseNo, "hello"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger message: %v", err)
	}
	if _, err := e.cases.SellerRespond(ctx, d.buyer, d.caseNo, SellerResponse{Action: ActionAcceptRefund}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("buyer as seller: %v", err)
	}
	if _, err := e.cases.Withdraw(ctx, d.seller, d.caseNo); !errors.Is(err, ErrForbidden) {
		t.Fatalf("seller withdraw: %v", err)
	}
	mod := Viewer{AccountID: uuid.New(), Moderator: true}
	if det, err := e.cases.Detail(ctx, mod, d.caseNo); err != nil || det.Role != "moderator" {
		t.Fatalf("moderator detail: %+v %v", det, err)
	}
	if _, err := e.cases.SellerRespond(ctx, d.seller, d.caseNo, SellerResponse{Action: "shrug"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad action: %v", err)
	}
	if _, err := e.cases.SellerRespond(ctx, d.seller, d.caseNo, SellerResponse{Action: ActionContest}); !errors.Is(err, ErrValidation) {
		t.Fatalf("contest without message: %v", err)
	}
}

// spec test 5: seller accepts a refund → CLOSED at once → dispute.resolved favor_buyer.
func TestSellerAcceptRefund_ClosesAndPublishesResolved(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	c, err := e.cases.SellerRespond(ctx, d.seller, d.caseNo, SellerResponse{Action: ActionAcceptRefund})
	if err != nil || c.Status != entity.StatusClosed || c.SLADueAt != nil {
		t.Fatalf("accept refund: %+v %v", c, err)
	}
	ev := e.outbox(d.caseNo, TopicDisputeResolved)
	if len(ev) != 1 || ev[0]["outcome"] != "favor_buyer" || ev[0]["decided_via"] != "agreement" ||
		ev[0]["order_id"] != d.orderID.String() {
		t.Fatalf("dispute.resolved: %+v", ev)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1 AND decided_via = 'agreement'
		AND outcome = 'favor_buyer' AND decided_by IS NULL AND policy_version = 'v1-draft'`, c.ID) != 1 {
		t.Fatal("agreement decision not recorded")
	}
	if _, err := e.cases.SellerRespond(ctx, d.seller, d.caseNo, SellerResponse{Action: ActionAcceptRefund}); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("second answer: %v", err)
	}
	if _, err := e.cases.PostMessage(ctx, d.buyer, d.caseNo, "thanks"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("message on a closed case: %v", err)
	}
	if len(e.outbox(d.caseNo, TopicDisputeResolved)) != 1 {
		t.Fatal("dispute.resolved must be published exactly once")
	}
	e.chainIntact(d.caseNo)
}

// spec test 6 (split deferred, ADR-006 Q5): a fix offer the buyer accepts closes
// for the seller; a rejected one goes to analysis without moving money.
func TestFixOffer_AcceptOrReject(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	due := time.Now().Add(5 * 24 * time.Hour)
	d := e.open()
	if _, err := e.cases.SellerRespond(ctx, d.seller, d.caseNo, SellerResponse{Action: ActionOffer,
		Message: "I will ship the missing src/ folder", FixDueAt: ptr(time.Now().Add(-time.Hour))}); !errors.Is(err, ErrValidation) {
		t.Fatalf("past due date: %v", err)
	}
	c, err := e.cases.SellerRespond(ctx, d.seller, d.caseNo, SellerResponse{Action: ActionOffer,
		Message: "I will ship the missing src/ folder", FixDueAt: &due})
	if err != nil || c.Status != entity.StatusNegotiating || c.SLADueAt == nil {
		t.Fatalf("offer: %+v %v", c, err)
	}
	det, _ := e.cases.Detail(ctx, d.buyer, d.caseNo)
	var offer fixOffer
	if last := det.Messages[len(det.Messages)-1]; json.Unmarshal(last.Offer, &offer) != nil || offer.Type != "fix" ||
		!offer.DueAt.Equal(due.UTC()) {
		t.Fatalf("offer not stored: %s", last.Offer)
	}
	if _, err := e.cases.RespondOffer(ctx, d.seller, d.caseNo, true, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("seller answering own offer: %v", err)
	}
	if c, err = e.cases.RespondOffer(ctx, d.buyer, d.caseNo, true, "OK, deal"); err != nil || c.Status != entity.StatusClosed {
		t.Fatalf("accept: %+v %v", c, err)
	}
	if ev := e.outbox(d.caseNo, TopicDisputeResolved); len(ev) != 1 || ev[0]["outcome"] != "favor_seller" {
		t.Fatalf("resolved: %+v", ev)
	}
	e.chainIntact(d.caseNo)

	d2 := e.open()
	_, _ = e.cases.SellerRespond(ctx, d2.seller, d2.caseNo, SellerResponse{Action: ActionOffer, Message: "fix soon", FixDueAt: &due})
	if c, err = e.cases.RespondOffer(ctx, d2.buyer, d2.caseNo, false, "No, I want my money back"); err != nil ||
		c.Status != entity.StatusAnalyzing || c.SLADueAt == nil {
		t.Fatalf("reject: %+v %v", c, err)
	}
	if len(e.outbox(d2.caseNo, TopicDisputeResolved)) != 0 {
		t.Fatal("a rejected offer must not move money")
	}
}

func ptr[T any](v T) *T { return &v }

func TestContest_GoesToAnalysis(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	c, err := e.cases.SellerRespond(context.Background(), d.seller, d.caseNo,
		SellerResponse{Action: ActionContest, Message: "It builds; the buyer used Node 16, the page says Node 20"})
	if err != nil || c.Status != entity.StatusAnalyzing || c.SellerSilent {
		t.Fatalf("contest: %+v %v", c, err)
	}
	if ev := e.outbox(d.caseNo, TopicSellerResponded); len(ev) != 1 || ev[0]["action"] != "contest" {
		t.Fatalf("seller_responded: %+v", ev)
	}
}

// spec test 7 / D4: a silent seller is escalated and flagged, never auto-lost.
func TestAdvanceDue_SilentSeller_FlaggedNotDecided(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	due := time.Now().Add(5 * 24 * time.Hour)
	neg := e.open()
	_, _ = e.cases.SellerRespond(ctx, neg.seller, neg.caseNo, SellerResponse{Action: ActionOffer, Message: "fix soon", FixDueAt: &due})

	e.cases.now = func() time.Time { return time.Now().Add(71 * time.Hour) }
	if _, err := e.cases.AdvanceDue(ctx); err != nil {
		t.Fatal(err)
	}
	if e.get(d.caseNo).Status != entity.StatusAwaitingSeller {
		t.Fatal("escalated before the deadline")
	}
	e.cases.now = func() time.Time { return time.Now().Add(73 * time.Hour) }
	for {
		n, err := e.cases.AdvanceDue(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if n == 0 {
			break
		}
	}
	c := e.get(d.caseNo)
	if c.Status != entity.StatusAnalyzing || !c.SellerSilent || c.SLADueAt == nil {
		t.Fatalf("silent seller: %+v", c)
	}
	if e.count(`SELECT count(*) FROM dispute.decisions WHERE case_id = $1`, c.ID) != 0 ||
		len(e.outbox(d.caseNo, TopicDisputeResolved)) != 0 {
		t.Fatal("silence must not decide the case (D4)")
	}
	if ev := e.outbox(d.caseNo, TopicDisputeEscalated); len(ev) != 1 || ev[0]["seller_silent"] != true {
		t.Fatalf("dispute.escalated: %+v", ev)
	}
	if c := e.get(neg.caseNo); c.Status != entity.StatusAnalyzing || c.SellerSilent {
		t.Fatalf("unanswered offer: %+v", c)
	}
	e.chainIntact(d.caseNo)
}

// ADR-006 Q6: withdrawing only before the seller answered; escrow reopens the window.
func TestWithdraw_PublishesWithdrawn(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	c, err := e.cases.Withdraw(ctx, d.buyer, d.caseNo)
	if err != nil || c.Status != entity.StatusWithdrawn {
		t.Fatalf("withdraw: %+v %v", c, err)
	}
	if ev := e.outbox(d.caseNo, TopicDisputeWithdrawn); len(ev) != 1 || ev[0]["order_id"] != d.orderID.String() {
		t.Fatalf("dispute.withdrawn: %+v", ev)
	}
	if _, err := e.cases.Withdraw(ctx, d.buyer, d.caseNo); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("second withdraw: %v", err)
	}
	contested := e.open()
	_, _ = e.cases.SellerRespond(ctx, contested.seller, contested.caseNo, SellerResponse{Action: ActionContest, Message: "no"})
	if _, err := e.cases.Withdraw(ctx, contested.buyer, contested.caseNo); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("withdraw after the seller answered: %v", err)
	}
}

func TestPostMessage_ChainedAndVisible(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	if _, err := e.cases.PostMessage(ctx, d.seller, d.caseNo, "  "); !errors.Is(err, ErrValidation) {
		t.Fatalf("blank: %v", err)
	}
	if _, err := e.cases.PostMessage(ctx, d.seller, d.caseNo, "Which Node version did you use?"); err != nil {
		t.Fatal(err)
	}
	det, _ := e.cases.Detail(ctx, d.buyer, d.caseNo)
	if len(det.Messages) != 2 || det.Messages[1].Party != "seller" {
		t.Fatalf("thread: %+v", det.Messages)
	}
	if e.count(`SELECT count(*) FROM dispute.case_events WHERE case_id = $1 AND action = 'message'`, det.Case.ID) != 1 {
		t.Fatal("message not chained")
	}
	e.chainIntact(d.caseNo)
}

func fileReq(data []byte, kind string) EvidenceRequest {
	sum := sha256.Sum256(data)
	return EvidenceRequest{Kind: kind, Filename: `..\..\build log.txt`, Size: int64(len(data)), SHA256: hex.EncodeToString(sum[:])}
}

// Evidence: presigned upload → verified, scanned, sealed; viewing is audited.
func TestEvidence_FileLifecycle(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	data := []byte("npm ERR! missing script: build\n")
	up, err := e.evidence.Submit(ctx, d.buyer, d.caseNo, fileReq(data, "file"))
	if err != nil || up.UploadURL == "" || up.Evidence.ScanStatus != "pending" || up.Evidence.Filename != "build log.txt" {
		t.Fatalf("submit: %+v %v", up, err)
	}
	id, key := up.Evidence.ID, up.Evidence.StorageKey
	if _, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, id); !errors.Is(err, ErrUploadMismatch) {
		t.Fatalf("complete before upload: %v", err)
	}
	_ = e.blob.Put(ctx, "stg", key, []byte("something else entirely"))
	if _, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, id); !errors.Is(err, ErrUploadMismatch) {
		t.Fatalf("wrong file: %v", err)
	}
	_ = e.blob.Put(ctx, "stg", key, data)
	if _, err := e.evidence.Complete(ctx, d.seller, d.caseNo, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("someone else completing: %v", err)
	}
	e.scanner.down = true
	if _, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, id); !errors.Is(err, ErrScanUnavailable) {
		t.Fatalf("scanner down: %v", err)
	}
	if _, _, err := e.evidence.Content(ctx, d.seller, d.caseNo, id); !errors.Is(err, ErrNotFound) {
		t.Fatal("an unscanned file must never be served")
	}
	e.scanner.down = false
	ev, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, id)
	if err != nil || ev.ScanStatus != "clean" || !strings.HasPrefix(ev.MimeType, "text/plain") {
		t.Fatalf("complete: %+v %v", ev, err)
	}
	sealed, _ := e.blob.Get(ctx, "evd", key, 1<<20)
	if len(sealed) == 0 || bytes.Contains(sealed, data) {
		t.Fatal("stored evidence must be sealed")
	}
	if _, err := e.blob.Get(ctx, "stg", key, 1<<20); !errors.Is(err, storage.ErrNotFound) {
		t.Fatal("staging copy must be removed")
	}
	if again, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, id); err != nil || again.ScanStatus != "clean" {
		t.Fatalf("idempotent complete: %+v %v", again, err)
	}
	// D5: the other party sees it; every read is audited.
	_, got, err := e.evidence.Content(ctx, d.seller, d.caseNo, id)
	if err != nil || !bytes.Equal(got, data) {
		t.Fatalf("seller view: %q %v", got, err)
	}
	if _, _, err := e.evidence.Content(ctx, Viewer{AccountID: uuid.New()}, d.caseNo, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger view: %v", err)
	}
	if e.count(`SELECT count(*) FROM dispute.evidence_access WHERE evidence_id = $1 AND role = 'seller'`, id) != 1 {
		t.Fatal("evidence view not audited")
	}
	if e.count(`SELECT count(*) FROM dispute.case_events WHERE case_id = $1 AND action = 'evidence_added'`, e.get(d.caseNo).ID) != 1 {
		t.Fatal("evidence not chained")
	}
	e.chainIntact(d.caseNo)
}

func TestEvidence_InfectedRejected_NotStored(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	data := []byte("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*")
	up, err := e.evidence.Submit(ctx, d.seller, d.caseNo, fileReq(data, "file"))
	if err != nil {
		t.Fatal(err)
	}
	_ = e.blob.Put(ctx, "stg", up.Evidence.StorageKey, data)
	ev, err := e.evidence.Complete(ctx, d.seller, d.caseNo, up.Evidence.ID)
	if err != nil || ev.ScanStatus != "infected" {
		t.Fatalf("infected: %+v %v", ev, err)
	}
	if _, err := e.blob.Get(ctx, "evd", up.Evidence.StorageKey, 1<<20); !errors.Is(err, storage.ErrNotFound) {
		t.Fatal("infected file must not be stored")
	}
	if _, _, err := e.evidence.Content(ctx, d.buyer, d.caseNo, up.Evidence.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("infected file must not be served")
	}
	e.chainIntact(d.caseNo)
}

func TestEvidence_ValidationVisibilityAndLimits(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	png := append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, 64)...)
	for name, req := range map[string]EvidenceRequest{
		"kind":       {Kind: "video"},
		"no reason":  {Kind: "text", Text: "private", Visibility: "staff_only"},
		"bad link":   {Kind: "link", URL: "javascript:alert(1)"},
		"too big":    {Kind: "file", Filename: "a", Size: 2 << 20, SHA256: strings.Repeat("a", 64)},
		"bad digest": {Kind: "file", Filename: "a", Size: 3, SHA256: "xyz"},
	} {
		if _, err := e.evidence.Submit(ctx, d.buyer, d.caseNo, req); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: %v", name, err)
		}
	}
	// staff_only: submitter and staff only (D5)
	priv, err := e.evidence.Submit(ctx, d.buyer, d.caseNo, EvidenceRequest{Kind: "text",
		Text: "My bank statement shows the charge", Visibility: "staff_only", VisibilityReason: "contains my bank account"})
	if err != nil || priv.UploadURL != "" || priv.Evidence.ScanStatus != "clean" {
		t.Fatalf("text evidence: %+v %v", priv, err)
	}
	visible := func(v Viewer) bool {
		det, err := e.cases.Detail(ctx, v, d.caseNo)
		if err != nil {
			t.Fatal(err)
		}
		for _, x := range det.Evidence {
			if x.ID == priv.Evidence.ID {
				return true
			}
		}
		return false
	}
	if !visible(d.buyer) || visible(d.seller) || !visible(Viewer{AccountID: uuid.New(), Admin: true}) {
		t.Fatal("staff_only visibility wrong")
	}
	// screenshot must really be an image (MIME sniffed, not trusted)
	txt := []byte("definitely not an image")
	up, _ := e.evidence.Submit(ctx, d.buyer, d.caseNo, fileReq(txt, "screenshot"))
	_ = e.blob.Put(ctx, "stg", up.Evidence.StorageKey, txt)
	if _, err := e.evidence.Complete(ctx, d.buyer, d.caseNo, up.Evidence.ID); !errors.Is(err, ErrValidation) {
		t.Fatalf("fake screenshot: %v", err)
	}
	shot, _ := e.evidence.Submit(ctx, d.seller, d.caseNo, fileReq(png, "screenshot"))
	_ = e.blob.Put(ctx, "stg", shot.Evidence.StorageKey, png)
	if ev, err := e.evidence.Complete(ctx, d.seller, d.caseNo, shot.Evidence.ID); err != nil || ev.MimeType != "image/png" {
		t.Fatalf("real screenshot: %+v %v", ev, err)
	}
	// MaxFiles = 2 per party (the pending fake screenshot counts)
	if _, err := e.evidence.Submit(ctx, d.buyer, d.caseNo, fileReq([]byte("b"), "file")); err != nil {
		t.Fatal(err)
	}
	if _, err := e.evidence.Submit(ctx, d.buyer, d.caseNo, fileReq([]byte("c"), "file")); !errors.Is(err, ErrEvidenceLimit) {
		t.Fatalf("limit: %v", err)
	}
	if _, err := e.evidence.Submit(ctx, Viewer{AccountID: uuid.New()}, d.caseNo, EvidenceRequest{Kind: "text", Text: "x"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger submit: %v", err)
	}
	e.chainIntact(d.caseNo)
}
