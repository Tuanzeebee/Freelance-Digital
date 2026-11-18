package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/rules"
)

// disputeCategories mirror escrow's list (spec 06 §5.1). They only steer
// analysis; they never decide an outcome.
var disputeCategories = map[string]bool{
	"not_as_described": true, "not_working": true, "missing_files": true, "corrupted_file": true,
	"malware": true, "license_issue": true, "other": true,
}

// Rationales for decisions the two parties reached themselves (≥ 50 chars,
// shown to both sides).
const (
	rationaleSellerRefund = "Agreement: the seller accepted a full refund to the buyer in the dispute thread."
	rationaleBuyerAccepts = "Agreement: the buyer accepted the seller's proposed fix and closed the dispute."
)

// Seller response actions (spec §9.1).
const (
	ActionAcceptRefund = "accept_refund"
	ActionOffer        = "offer"
	ActionContest      = "contest"
)

// maxFixDays bounds a proposed fix deadline.
const maxFixDays = 30

// CaseSettings are the case deadlines and authority limits ([GIẢ ĐỊNH]
// values in ADR-006, all configurable).
type CaseSettings struct {
	ResponseWindow  time.Duration // seller to answer / buyer to reply to an offer (72h, D4)
	AnalysisTimeout time.Duration // ANALYZING → IN_REVIEW even without results (30')
	ReviewSLA       time.Duration // target for a staff decision once IN_REVIEW
	AppealWindow    time.Duration // decision → money moves (7 days, D6)
	ClaimTTL        time.Duration // a claim lapses after this without a decision (2h)
	ModeratorMaxVND *big.Int      // moderators decide VND cases up to this; above → admin + four-eyes
	FreezeMax       time.Duration // a violation freeze lapses (and escalates) after this (7 days, §7.1)
	InfoWindow      time.Duration // AWAITING_INFO: reporter or seller to answer (5 days, §4.2)
	StrikeTTL       time.Duration // strikes stay active this long (12 months)
	TierStrikes     int           // weighted active seller strikes that raise the holdback tier (2)
	SuspendStrikes  int           // ... that suspend the seller (5)
	// RequireSignature: staff rulings on disputes need an EIP-712 signature
	// from an approved arbiter wallet (DISPUTE_DECISION_SIGNATURE=required, §6).
	RequireSignature bool
	// Domains: the EIP-712 signing domains (chain id from config, salt from
	// APP_ENV). Required: a usecase without them refuses to build.
	Domains eip712.Domains
}

// CaseUsecase runs a dispute's life: opening from escrow.disputed, the
// parties' exchange, the staff review (queue, claim, decision, four-eyes),
// the appeal window and the deadlines. It never moves money: CLOSED
// publishes dispute.resolved and escrow settles (ADR-006 Q3).
type CaseUsecase struct {
	store *repository.Store
	cfg   CaseSettings
	now   func() time.Time
}

// NewCaseUsecase returns a CaseUsecase.
func NewCaseUsecase(store *repository.Store, cfg CaseSettings) *CaseUsecase {
	if cfg.Domains.Decision.ChainID == 0 || cfg.Domains.Registration.ChainID == 0 {
		panic("usecase.NewCaseUsecase: CaseSettings.Domains not set")
	}
	return &CaseUsecase{store: store, cfg: cfg, now: Clock}
}

// toAnalysis moves a case into ANALYZING with the analysis deadline and asks
// for the machine checks (asset-worker re-check, M04 AI) in the same commit.
func (u *CaseUsecase) toAnalysis(ctx context.Context, tx *repository.Tx, c *entity.Case, ch Change, now time.Time) error {
	if c.Kind == entity.KindPostRelease {
		// The buyer has used the files for days: a re-check of the original
		// proves nothing, so a person decides (ADR-053). Straight to review.
		due := now.Add(u.cfg.ReviewSLA)
		c.SLADueAt = &due
		return transition(ctx, tx, c, entity.StatusInReview, ch, now)
	}
	due := now.Add(u.cfg.AnalysisTimeout)
	c.SLADueAt = &due
	if err := transition(ctx, tx, c, entity.StatusAnalyzing, ch, now); err != nil {
		return err
	}
	return requestAnalysis(ctx, tx, c)
}

// escrowDisputed is escrow.disputed (escrow-service settle_usecase.go).
type escrowDisputed struct {
	EventID  string `json:"event_id"`
	OrderID  string `json:"order_id"`
	BuyerID  string `json:"buyer_id"`
	SellerID string `json:"seller_id"`
	AssetID  string `json:"asset_id"`
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
	Reason   string `json:"reason"`
	Category string `json:"category"`
	// ParentCaseID is set when escrow disputed the order itself because the
	// asset was removed for a violation (violation.enforced): a system dispute.
	ParentCaseID string `json:"parent_case_id"`
	// escrow.claim_opened only (ADR-053): what the buyer asks back and the
	// holdback still held, the ceiling of any ruling.
	RequestedAmount string `json:"requested_amount"`
	MaxAmount       string `json:"max_amount"`
}

func permanent(op, msg string) error { return fmt.Errorf("%s: %w: %s", op, queue.ErrPermanent, msg) }

// OpenFromEscrow creates the case for an order escrow just froze. Escrow
// already checked buyer and claim window (ADR-006 Q2); a redelivery or a
// second event for the same open order creates nothing.
func (u *CaseUsecase) OpenFromEscrow(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.OpenFromEscrow"
	var e escrowDisputed
	if err := json.Unmarshal(payload, &e); err != nil {
		return permanent(op, "bad payload")
	}
	orderID, err1 := uuid.Parse(e.OrderID)
	buyerID, err2 := uuid.Parse(e.BuyerID)
	sellerID, err3 := uuid.Parse(e.SellerID)
	assetID, err4 := uuid.Parse(e.AssetID)
	amount, ok := new(big.Int).SetString(e.Amount, 10)
	switch {
	case errors.Join(err1, err2, err3, err4) != nil, e.EventID == "":
		return permanent(op, "bad ids")
	case !ok || amount.Sign() <= 0, e.Currency != "VND" && e.Currency != "AVAX_WEI":
		return permanent(op, "bad amount")
	case !disputeCategories[e.Category] && !(e.ParentCaseID != "" && claimTypes[e.Category]):
		return permanent(op, "bad category")
	case strings.TrimSpace(e.Reason) == "":
		return permanent(op, "empty reason")
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		fresh, err := tx.MarkProcessed(ctx, e.EventID)
		if err != nil || !fresh {
			return err
		}
		if e.ParentCaseID != "" {
			return u.openSystemDispute(ctx, tx, &e, orderID, buyerID, sellerID, assetID, amount, now)
		}
		return u.openBuyerCase(ctx, tx, &e, &entity.Case{Kind: entity.KindOrderDispute, OrderID: &orderID,
			AssetID: assetID, BuyerID: &buyerID, SellerID: sellerID, Amount: amount}, "Buyer opened a dispute", now)
	})
	if errors.Is(err, repository.ErrDuplicate) {
		return permanent(op, "an open case already exists for order "+e.OrderID)
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// OpenFromClaim opens a post_release case from escrow.claim_opened (ADR-053):
// a buyer reporting a problem after the order COMPLETED. Escrow checked the
// buyer, the claim period and the holdback; amount is what the buyer asks
// back, max_amount the holdback still held. Redeliveries create nothing.
func (u *CaseUsecase) OpenFromClaim(ctx context.Context, payload []byte) error {
	const op = "CaseUsecase.OpenFromClaim"
	var e escrowDisputed
	if err := json.Unmarshal(payload, &e); err != nil {
		return permanent(op, "bad payload")
	}
	orderID, err1 := uuid.Parse(e.OrderID)
	buyerID, err2 := uuid.Parse(e.BuyerID)
	sellerID, err3 := uuid.Parse(e.SellerID)
	assetID, err4 := uuid.Parse(e.AssetID)
	requested, ok1 := new(big.Int).SetString(e.RequestedAmount, 10)
	max, ok2 := new(big.Int).SetString(e.MaxAmount, 10)
	switch {
	case errors.Join(err1, err2, err3, err4) != nil, e.EventID == "":
		return permanent(op, "bad ids")
	case !ok1 || !ok2 || requested.Sign() <= 0 || requested.Cmp(max) > 0, e.Currency != "VND" && e.Currency != "AVAX_WEI":
		return permanent(op, "bad amount")
	case !disputeCategories[e.Category]:
		return permanent(op, "bad category")
	case strings.TrimSpace(e.Reason) == "":
		return permanent(op, "empty reason")
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		fresh, err := tx.MarkProcessed(ctx, e.EventID)
		if err != nil || !fresh {
			return err
		}
		return u.openBuyerCase(ctx, tx, &e, &entity.Case{Kind: entity.KindPostRelease, OrderID: &orderID,
			AssetID: assetID, BuyerID: &buyerID, SellerID: sellerID, Amount: requested, MaxAmount: max},
			"Buyer reported a problem after completion", now)
	})
	if errors.Is(err, repository.ErrDuplicate) {
		return permanent(op, "an open case already exists for order "+e.OrderID)
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// openBuyerCase stores a case the buyer opened through escrow, with the
// buyer's reason as its first message, and announces it (dispute.opened).
func (u *CaseUsecase) openBuyerCase(ctx context.Context, tx *repository.Tx, e *escrowDisputed, c *entity.Case,
	summary string, now time.Time) error {
	policy, err := tx.CurrentPolicy(ctx, now)
	if err != nil {
		return err
	}
	caseNo, err := tx.NextCaseNo(ctx, c.Kind, now)
	if err != nil {
		return err
	}
	due := now.Add(u.cfg.ResponseWindow)
	c.ID, c.CaseNo, c.Status, c.OpenerID, c.Category, c.Currency = uuid.New(), caseNo, entity.StatusAwaitingSeller,
		c.BuyerID, e.Category, e.Currency
	c.SLADueAt, c.PolicyVersion, c.CreatedAt, c.UpdatedAt = &due, policy, now, now
	if err := tx.InsertCase(ctx, c); err != nil {
		return err
	}
	m := &entity.Message{ID: uuid.New(), CaseID: c.ID, AuthorID: *c.BuyerID, Party: roleBuyer, Body: e.Reason, CreatedAt: now}
	if err := tx.InsertMessage(ctx, m); err != nil {
		return err
	}
	if err := appendEvent(ctx, tx, c.ID, "", c.Status, Change{Action: "opened", Actor: entity.ActorBuyer,
		ActorID: c.BuyerID, Payload: messageDigest(m), Summary: summary + " (" + e.Category + ")"}, now); err != nil {
		return err
	}
	return enqueue(ctx, tx, TopicDisputeOpened, newCaseMessage(c, now))
}

// openSystemDispute opens the order's case under the enforced violation and
// decides it at once by rule R7 (favor_buyer) — into the appeal window like
// any ruling, so money still waits for the window (D6).
func (u *CaseUsecase) openSystemDispute(ctx context.Context, tx *repository.Tx, e *escrowDisputed, orderID, buyerID,
	sellerID, assetID uuid.UUID, amount *big.Int, now time.Time) error {
	const op = "CaseUsecase.openSystemDispute"
	parentID, err := uuid.Parse(e.ParentCaseID)
	if err != nil {
		return permanent(op, "bad parent case id")
	}
	parent, err := tx.LockCaseByID(ctx, parentID)
	if errors.Is(err, repository.ErrNotFound) {
		return permanent(op, "unknown parent case "+e.ParentCaseID)
	}
	if err != nil {
		return err
	}
	if parent.Kind != entity.KindViolation || parent.AssetID != assetID || !enforcedStatuses[parent.Status] {
		return permanent(op, "parent case "+parent.CaseNo+" is not an enforced violation of this asset")
	}
	policy, err := tx.CurrentPolicy(ctx, now)
	if err != nil {
		return err
	}
	caseNo, err := tx.NextCaseNo(ctx, entity.KindSystemDispute, now)
	if err != nil {
		return err
	}
	c := &entity.Case{ID: uuid.New(), CaseNo: caseNo, Kind: entity.KindSystemDispute, Status: entity.StatusAnalyzing,
		OrderID: &orderID, AssetID: assetID, BuyerID: &buyerID, SellerID: sellerID, Category: e.Category,
		Currency: e.Currency, Amount: amount, ParentCaseID: &parent.ID, PolicyVersion: policy, CreatedAt: now, UpdatedAt: now}
	if err := tx.InsertCase(ctx, c); err != nil {
		return err
	}
	if err := appendEvent(ctx, tx, c.ID, "", c.Status, Change{Action: "opened", Actor: entity.ActorSystem,
		Summary: "Opened by the platform: the asset was removed for violation " + parent.CaseNo}, now); err != nil {
		return err
	}
	if err := enqueue(ctx, tx, TopicDisputeOpened, newCaseMessage(c, now)); err != nil {
		return err
	}
	m := rules.AssetRemoved(parent.CaseNo)
	return u.decide(ctx, tx, c, &entity.Decision{DecidedVia: decidedViaRule, RuleID: m.RuleID + "@" + rules.Version,
		Outcome: m.Outcome, Rationale: m.Rationale}, entity.ActorSystem, now)
}

// enforcedStatuses: a violation whose enforcement already ran.
var enforcedStatuses = map[entity.Status]bool{
	entity.StatusEnforced: true, entity.StatusAppealWindow: true, entity.StatusAppealed: true,
	entity.StatusInAppealReview: true, entity.StatusClosed: true, entity.StatusFinal: true,
}

func messageDigest(m *entity.Message) []byte {
	return digest(struct{ ID, Party, Body, Offer string }{m.ID.String(), m.Party, m.Body, string(m.Offer)})
}

// onCase runs fn on a locked case the viewer takes part in and returns the
// case after commit.
func (u *CaseUsecase) onCase(ctx context.Context, v Viewer, caseNo string,
	fn func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error) (*entity.Case, error) {
	var out *entity.Case
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, err := tx.LockCase(ctx, caseNo)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		role, err := roleFor(ctx, tx, c, v)
		if err != nil {
			return err
		}
		if role == "" {
			return ErrNotFound
		}
		if err := fn(tx, c, role, u.now().UTC().Truncate(time.Microsecond)); err != nil {
			return err
		}
		out = c
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase: %w", err)
	}
	return out, nil
}

// SellerResponse is the seller's answer to a dispute (spec §9.1).
type SellerResponse struct {
	Action   string     // accept_refund | offer | contest
	Message  string     // required for offer and contest
	FixDueAt *time.Time // offer: when the fixed version will be delivered
}

// fixOffer is the structured offer stored with the message. Only "fix": a
// partial refund is split, deferred (ADR-006 Q5); a full refund is accept_refund.
type fixOffer struct {
	Type  string    `json:"type"`
	DueAt time.Time `json:"due_at"`
}

func cleanBody(s string) (string, error) {
	s = strings.TrimSpace(s)
	if n := len([]rune(s)); n < 1 || n > 4000 {
		return "", fmt.Errorf("%w: message must be 1–4000 characters", ErrValidation)
	}
	return s, nil
}

// SellerRespond applies the seller's answer while the case awaits it.
func (u *CaseUsecase) SellerRespond(ctx context.Context, v Viewer, caseNo string, in SellerResponse) (*entity.Case, error) {
	var body string
	var err error
	switch in.Action {
	case ActionAcceptRefund:
	case ActionOffer, ActionContest:
		if body, err = cleanBody(in.Message); err != nil {
			return nil, err
		}
	default:
		return nil, fmt.Errorf("%w: action must be accept_refund, offer or contest", ErrValidation)
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleSeller {
			return ErrForbidden
		}
		if c.Status != entity.StatusAwaitingSeller {
			return ErrInvalidState
		}
		seller := v.AccountID
		switch in.Action {
		case ActionAcceptRefund:
			if err := u.closeByAgreement(ctx, tx, c, outcomeFavorBuyer, entity.ActorSeller, seller,
				rationaleSellerRefund, "Seller accepted a full refund", now); err != nil {
				return err
			}
		case ActionOffer:
			if in.FixDueAt == nil || !in.FixDueAt.After(now) || in.FixDueAt.After(now.AddDate(0, 0, maxFixDays)) {
				return fmt.Errorf("%w: fix_due_at must be within the next %d days", ErrValidation, maxFixDays)
			}
			offer, _ := json.Marshal(fixOffer{Type: "fix", DueAt: in.FixDueAt.UTC()})
			m := &entity.Message{ID: uuid.New(), CaseID: c.ID, AuthorID: seller, Party: roleSeller, Body: body,
				Offer: offer, CreatedAt: now}
			if err := tx.InsertMessage(ctx, m); err != nil {
				return err
			}
			due := now.Add(u.cfg.ResponseWindow) // the buyer's turn now
			c.SLADueAt = &due
			if err := transition(ctx, tx, c, entity.StatusNegotiating, Change{Action: "offer", Actor: entity.ActorSeller,
				ActorID: &seller, Payload: messageDigest(m), Summary: "Seller proposed a fix"}, now); err != nil {
				return err
			}
		case ActionContest:
			m := &entity.Message{ID: uuid.New(), CaseID: c.ID, AuthorID: seller, Party: roleSeller, Body: body, CreatedAt: now}
			if err := tx.InsertMessage(ctx, m); err != nil {
				return err
			}
			if err := u.toAnalysis(ctx, tx, c, Change{Action: "contest", Actor: entity.ActorSeller,
				ActorID: &seller, Payload: messageDigest(m), Summary: "Seller contested the dispute"}, now); err != nil {
				return err
			}
		}
		msg := newCaseMessage(c, now)
		msg.Action = in.Action
		return enqueue(ctx, tx, TopicSellerResponded, msg)
	})
}

// RespondOffer is the buyer accepting (case closes in the seller's favour)
// or rejecting (case goes to analysis) the seller's fix offer.
func (u *CaseUsecase) RespondOffer(ctx context.Context, v Viewer, caseNo string, accept bool, message string) (*entity.Case, error) {
	body := strings.TrimSpace(message)
	if body != "" {
		var err error
		if body, err = cleanBody(body); err != nil {
			return nil, err
		}
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleBuyer {
			return ErrForbidden
		}
		if c.Status != entity.StatusNegotiating {
			return ErrInvalidState
		}
		buyer := v.AccountID
		var payload []byte
		if body != "" {
			m := &entity.Message{ID: uuid.New(), CaseID: c.ID, AuthorID: buyer, Party: roleBuyer, Body: body, CreatedAt: now}
			if err := tx.InsertMessage(ctx, m); err != nil {
				return err
			}
			payload = messageDigest(m)
		}
		if accept {
			return u.closeByAgreement(ctx, tx, c, outcomeFavorSeller, entity.ActorBuyer, buyer,
				rationaleBuyerAccepts, "Buyer accepted the seller's fix", now)
		}
		return u.toAnalysis(ctx, tx, c, Change{Action: "offer_rejected", Actor: entity.ActorBuyer,
			ActorID: &buyer, Payload: payload, Summary: "Buyer rejected the seller's offer"}, now)
	})
}

// closeByAgreement records the parties' own settlement and closes the case
// at once: nothing to appeal, so dispute.resolved goes out now (spec §4.1).
func (u *CaseUsecase) closeByAgreement(ctx context.Context, tx *repository.Tx, c *entity.Case, outcome string,
	actor entity.Actor, actorID uuid.UUID, rationale, summary string, now time.Time) error {
	policy, err := tx.CurrentPolicy(ctx, now)
	if err != nil {
		return err
	}
	d := &entity.Decision{ID: uuid.New(), CaseID: c.ID, Stage: stageInitial, DecidedVia: decidedViaAgreement,
		Outcome: outcome, Rationale: rationale, PolicyVersion: policy, CreatedAt: now}
	if err := tx.InsertDecision(ctx, d); err != nil {
		return err
	}
	c.SLADueAt = nil
	if err := transition(ctx, tx, c, entity.StatusClosed, Change{Action: "agreement", Actor: actor, ActorID: &actorID,
		Payload: decisionDigest(d), Summary: summary}, now); err != nil {
		return err
	}
	msg := newCaseMessage(c, now)
	msg.Outcome, msg.DecidedVia, msg.Amount = outcome, decidedViaAgreement, resolvedAmount(c, d)
	return enqueue(ctx, tx, TopicDisputeResolved, msg)
}

// Withdraw is the buyer dropping the dispute before the seller answered;
// escrow reopens the (not extended) claim window (ADR-006 Q6).
func (u *CaseUsecase) Withdraw(ctx context.Context, v Viewer, caseNo string) (*entity.Case, error) {
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleBuyer {
			return ErrForbidden
		}
		if c.Status != entity.StatusAwaitingSeller {
			return ErrInvalidState
		}
		buyer := v.AccountID
		c.SLADueAt = nil
		if err := transition(ctx, tx, c, entity.StatusWithdrawn, Change{Action: "withdrawn", Actor: entity.ActorBuyer,
			ActorID: &buyer, Summary: "Buyer withdrew the dispute"}, now); err != nil {
			return err
		}
		return enqueue(ctx, tx, TopicDisputeWithdrawn, newCaseMessage(c, now))
	})
}

// PostMessage adds a post to an open case thread (parties and staff).
func (u *CaseUsecase) PostMessage(ctx context.Context, v Viewer, caseNo, text string) (*entity.Message, error) {
	body, err := cleanBody(text)
	if err != nil {
		return nil, err
	}
	var m *entity.Message
	_, err = u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if closedStatuses[c.Status] {
			return ErrInvalidState
		}
		m = &entity.Message{ID: uuid.New(), CaseID: c.ID, AuthorID: v.AccountID, Party: role, Body: body, CreatedAt: now}
		if err := tx.InsertMessage(ctx, m); err != nil {
			return err
		}
		id := v.AccountID
		if err := appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "message", Actor: actorOf(role),
			ActorID: &id, Payload: messageDigest(m), Summary: strings.ToUpper(role[:1]) + role[1:] + " posted a message"}, now); err != nil {
			return err
		}
		if c.Status == entity.StatusAwaitingInfo && role == c.AwaitingParty {
			return u.backToReview(ctx, tx, c, "info_provided", "The "+role+" answered; back to the moderator",
				actorOf(role), &id, now)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return m, nil
}

// CaseDetail is what a party or staff member sees of a case.
type CaseDetail struct {
	Case      *entity.Case
	Role      string
	Messages  []entity.Message
	Evidence  []*entity.Evidence
	Decisions []*entity.Decision
	Analyses  []*entity.Analysis // staff only
	Reports   []*entity.Report   // violations; reporter identity is for staff only (handler)
	Appeals   []*entity.Appeal   // staff and the buyer/seller, not reporters; who is staff only (handler)
	// BuyerHistory is the buyer's other order disputes over the strike lifetime:
	// staff only, order disputes only, for a person to read (D1).
	BuyerHistory *entity.BuyerHistory
	// Now is the business clock (demo clock in development/test): deadlines
	// are on it, so the web counts down from here, not from the browser.
	Now time.Time
}

// Detail returns a case with its thread and the evidence the viewer may see
// (D5: staff_only items only to staff and their submitter).
func (u *CaseUsecase) Detail(ctx context.Context, v Viewer, caseNo string) (*CaseDetail, error) {
	c, err := u.store.CaseByNo(ctx, caseNo)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
	}
	role, err := roleFor(ctx, u.store, c, v)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
	}
	if role == "" {
		return nil, ErrNotFound
	}
	msgs, err := u.store.Messages(ctx, c.ID)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
	}
	all, err := u.store.EvidenceOf(ctx, c.ID)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
	}
	ev := make([]*entity.Evidence, 0, len(all))
	for _, e := range all {
		if canSee(e, v, role) {
			ev = append(ev, e)
		}
	}
	ds, err := u.store.Decisions(ctx, c.ID)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
	}
	d := &CaseDetail{Case: c, Role: role, Messages: msgs, Evidence: ev, Decisions: ds, Now: u.now().UTC()}
	if c.Kind == entity.KindViolation {
		if d.Reports, err = u.store.Reports(ctx, c.ID); err != nil {
			return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
		}
	}
	if isStaff(role) || role == roleBuyer || role == roleSeller {
		if d.Appeals, err = u.store.Appeals(ctx, c.ID); err != nil {
			return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
		}
	}
	if isStaff(role) {
		if d.Analyses, err = u.store.Analyses(ctx, c.ID); err != nil {
			return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
		}
		if (c.Kind == entity.KindOrderDispute || c.Kind == entity.KindPostRelease) && c.BuyerID != nil {
			if d.BuyerHistory, err = u.store.BuyerHistory(ctx, *c.BuyerID, c.ID, d.Now.Add(-u.cfg.StrikeTTL), d.Now); err != nil {
				return nil, fmt.Errorf("CaseUsecase.Detail: %w", err)
			}
		}
	}
	return d, nil
}

func canSee(e *entity.Evidence, v Viewer, role string) bool {
	return e.Visibility != "staff_only" || isStaff(role) || (e.SubmittedBy != nil && *e.SubmittedBy == v.AccountID)
}

// Mine lists the viewer's newest cases, optionally for one order (the
// buyer finds the case_no after POST /orders/:id/dispute).
func (u *CaseUsecase) Mine(ctx context.Context, v Viewer, orderID *uuid.UUID) ([]*entity.Case, error) {
	// ponytail: newest 50, no pagination; add a cursor when someone has more.
	cs, err := u.store.MyCases(ctx, v.AccountID, orderID, 50)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Mine: %w", err)
	}
	return cs, nil
}

// AdvanceDue moves every case whose step deadline passed (dispute-worker):
//   - AWAITING_SELLER / NEGOTIATING → ANALYZING (silent seller flagged, never
//     auto-lost, D4);
//   - ANALYZING → IN_REVIEW, with whatever analysis arrived (spec §4.1);
//   - AWAITING_INFO → IN_REVIEW when the asked party stays silent (§4.2);
//   - APPEAL_WINDOW → CLOSED, publishing dispute.resolved: the only place
//     money moves for a staff decision (D6);
//   - a violation freeze past FreezeMax is lifted and escalated (§7.1).
func (u *CaseUsecase) AdvanceDue(ctx context.Context) (int, error) {
	now := u.now().UTC().Truncate(time.Microsecond)
	nos, err := u.store.DueCases(ctx, []string{string(entity.StatusAwaitingSeller), string(entity.StatusNegotiating),
		string(entity.StatusAnalyzing), string(entity.StatusAwaitingInfo), string(entity.StatusAppealWindow)}, now, 100)
	if err != nil {
		return 0, fmt.Errorf("CaseUsecase.AdvanceDue: %w", err)
	}
	n := u.expireFreezes(ctx, now)
	for _, no := range nos {
		done := false
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			c, err := tx.LockCase(ctx, no)
			if err != nil {
				return err
			}
			if c.SLADueAt == nil || c.SLADueAt.After(now) {
				return nil // moved on meanwhile
			}
			done = true
			switch c.Status {
			case entity.StatusAwaitingSeller, entity.StatusNegotiating:
				summary := "Buyer did not reply to the offer in time"
				if c.Status == entity.StatusAwaitingSeller {
					c.SellerSilent = true
					summary = "Seller did not respond in time"
				}
				if err := u.toAnalysis(ctx, tx, c, Change{Action: "response_timeout", Actor: entity.ActorSystem,
					Summary: summary}, now); err != nil {
					return err
				}
				return enqueue(ctx, tx, TopicDisputeEscalated, newCaseMessage(c, now))
			case entity.StatusAnalyzing:
				due := now.Add(u.cfg.ReviewSLA)
				c.SLADueAt = &due
				return transition(ctx, tx, c, entity.StatusInReview, Change{Action: "queued_for_review",
					Actor: entity.ActorSystem, Summary: "Sent to a moderator"}, now)
			case entity.StatusAwaitingInfo:
				return u.backToReview(ctx, tx, c, "info_timeout", "No answer in time; back to the moderator",
					entity.ActorSystem, nil, now)
			case entity.StatusAppealWindow:
				final, err := parentFinal(ctx, tx, c)
				if err != nil {
					return err
				}
				if !final { // R7 waits for its violation's appeal; look again in a minute
					// ponytail: fixed 1' recheck; key it to the parent's deadline if backlogs grow.
					due := now.Add(time.Minute)
					c.SLADueAt, c.UpdatedAt, done = &due, now, false
					return tx.SaveCase(ctx, c)
				}
				return u.close(ctx, tx, c, entity.ActorSystem, nil, "Appeal window ended", now)
			}
			done = false
			return nil
		})
		if err != nil {
			log.Printf("advance %s: %v", no, err)
			continue
		}
		if done {
			n++
		}
	}
	return n, nil
}

// expireFreezes lifts and escalates freezes that ran out on unhandled reports.
func (u *CaseUsecase) expireFreezes(ctx context.Context, now time.Time) int {
	statuses := make([]string, 0, len(freezable))
	for s := range freezable {
		statuses = append(statuses, string(s))
	}
	nos, err := u.store.DueFreezes(ctx, statuses, now, 100)
	if err != nil {
		log.Printf("expire freezes: %v", err)
		return 0
	}
	n := 0
	for _, no := range nos {
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			c, err := tx.LockCase(ctx, no)
			if err != nil {
				return err
			}
			if c.FrozenUntil == nil || c.FrozenUntil.After(now) || !freezable[c.Status] {
				return nil // handled meanwhile
			}
			n++
			return u.expireFreeze(ctx, tx, c, now)
		})
		if err != nil {
			log.Printf("expire freeze %s: %v", no, err)
		}
	}
	return n
}

// close ends the appeal window and publishes the decision in force as
// dispute.resolved — once: the case row is locked and CLOSED has no exit.
func (u *CaseUsecase) close(ctx context.Context, tx *repository.Tx, c *entity.Case, actor entity.Actor,
	actorID *uuid.UUID, summary string, now time.Time) error {
	d, err := tx.LatestDecision(ctx, c.ID)
	if err != nil {
		return err
	}
	c.SLADueAt = nil
	if err := transition(ctx, tx, c, entity.StatusClosed, Change{Action: "closed", Actor: actor, ActorID: actorID,
		Payload: decisionDigest(d), Summary: summary}, now); err != nil {
		return err
	}
	if c.Kind == entity.KindViolation {
		return u.closeEnforced(ctx, tx, c, now) // a report has no order: no dispute.resolved
	}
	msg := newCaseMessage(c, now)
	msg.Outcome, msg.DecidedVia, msg.Amount = d.Outcome, d.DecidedVia, resolvedAmount(c, d)
	return enqueue(ctx, tx, TopicDisputeResolved, msg)
}

// resolvedAmount is what dispute.resolved tells escrow to give back: the
// staff-set amount of a post_release ruling, else all (favor_buyer: the
// order amount, or the post_release request) or nothing.
func resolvedAmount(c *entity.Case, d *entity.Decision) string {
	switch {
	case d.Amount != nil:
		return d.Amount.String()
	case d.Outcome == outcomeFavorBuyer && c.Amount != nil:
		return c.Amount.String()
	}
	return "0"
}
