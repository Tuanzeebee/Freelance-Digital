// Package entity holds dispute-service structs only (no behaviour).
package entity

import (
	"encoding/json"
	"math/big"
	"time"

	"github.com/google/uuid"
)

// Kind selects which state machine a case follows (spec §1.2).
type Kind string

const (
	KindOrderDispute  Kind = "order_dispute"  // buyer disputes one order
	KindSystemDispute Kind = "system_dispute" // opened by enforcement for orders of a removed asset
	KindViolation     Kind = "violation"      // anyone reports an asset
	KindPostRelease   Kind = "post_release"   // buyer claims after the order COMPLETED (ADR-053)
)

// Status of a case (ADR-006 state machine).
type Status string

const (
	StatusAwaitingSeller   Status = "AWAITING_SELLER"
	StatusNegotiating      Status = "NEGOTIATING"
	StatusAnalyzing        Status = "ANALYZING"
	StatusInReview         Status = "IN_REVIEW"
	StatusAwaitingApproval Status = "AWAITING_APPROVAL" // four-eyes (D9)
	StatusAwaitingInfo     Status = "AWAITING_INFO"
	StatusConfirmed        Status = "CONFIRMED"
	StatusEnforced         Status = "ENFORCED"
	StatusRejected         Status = "REJECTED"
	StatusWithdrawn        Status = "WITHDRAWN"
	StatusAppealWindow     Status = "APPEAL_WINDOW"
	StatusAppealed         Status = "APPEALED"
	StatusInAppealReview   Status = "IN_APPEAL_REVIEW"
	StatusClosed           Status = "CLOSED"
	StatusFinal            Status = "FINAL"
)

// Actor is the role that caused a case event.
type Actor string

const (
	ActorBuyer     Actor = "buyer"
	ActorSeller    Actor = "seller"
	ActorReporter  Actor = "reporter"
	ActorModerator Actor = "moderator"
	ActorAdmin     Actor = "admin"
	ActorSystem    Actor = "system"
)

// Case is one dispute or violation (table dispute.cases).
type Case struct {
	ID            uuid.UUID
	CaseNo        string
	Kind          Kind
	Status        Status
	OrderID       *uuid.UUID
	AssetID       uuid.UUID
	OpenerID      *uuid.UUID
	BuyerID       *uuid.UUID
	SellerID      uuid.UUID
	Category      string
	Currency      string   // VND | AVAX_WEI; empty for violations
	Amount        *big.Int // nil for violations; post_release: what the buyer asked for
	MaxAmount     *big.Int // post_release only: holdback held when the claim opened
	AssignedTo    *uuid.UUID
	AssignedAt    *time.Time
	SLADueAt      *time.Time
	SellerSilent  bool
	ParentCaseID  *uuid.UUID
	PolicyVersion string
	CreatedAt     time.Time
	UpdatedAt     time.Time

	// Four-eyes proposal waiting for a second approver (D9).
	ProposedOutcome   string
	ProposedRationale string
	ProposedBy        *uuid.UUID
	ProposedAt        *time.Time
	ProposedAmount    *big.Int // post_release
	// Both parties accepting the decision close the appeal window early (D6).
	BuyerAcceptedAt  *time.Time
	SellerAcceptedAt *time.Time
	// Violation only: freeze flag beside the status (D2). FrozenUntil set =
	// frozen now; FrozenAt set = was frozen once (never re-frozen).
	FrozenAt     *time.Time
	FrozenUntil  *time.Time
	FreezeReason string
	EscalatedAt  *time.Time // freeze ran out unhandled: an admin must look
	// AwaitingParty is who AWAITING_INFO waits for: reporter | seller.
	AwaitingParty string
}

// Report is one violation report (table dispute.violation_reports). A
// guest's email is kept only sealed and as a keyed hash; CaseID is nil until
// the guest confirmed the email link.
type Report struct {
	ID              uuid.UUID
	CaseID          *uuid.UUID
	AssetID         uuid.UUID
	ReporterID      *uuid.UUID
	EmailHash       []byte
	EmailSealed     []byte
	EmailVerifiedAt *time.Time
	IPHash          []byte
	VerifyTokenHash []byte
	VerifyExpiresAt *time.Time
	ClaimType       string
	IsRightsHolder  bool
	OriginalURL     string
	Statement       string
	BadFaithAt      *time.Time
	CreatedAt       time.Time
}

// CaseEvent is one hash-chained, append-only timeline entry.
type CaseEvent struct {
	ID            uuid.UUID
	CaseID        uuid.UUID
	Seq           int
	FromStatus    Status
	ToStatus      Status
	Action        string
	ActorRole     Actor
	ActorID       *uuid.UUID
	PayloadHash   []byte // hash of the decision/evidence/message the event is about
	PublicSummary string
	EventHash     []byte
	CreatedAt     time.Time
}

// Evidence is one item a party submitted (table dispute.evidence). Files are
// stored sealed; ContentHash is the SHA-256 of the plaintext.
type Evidence struct {
	ID               uuid.UUID  `json:"id"`
	CaseID           uuid.UUID  `json:"-"`
	SubmittedBy      *uuid.UUID `json:"-"`
	Party            string     `json:"party"`
	Kind             string     `json:"kind"` // file | screenshot | link | text
	StorageKey       string     `json:"-"`
	URL              string     `json:"url,omitempty"`
	Text             string     `json:"text,omitempty"`
	Filename         string     `json:"filename,omitempty"`
	ContentHash      []byte     `json:"content_hash"`
	SizeBytes        int64      `json:"size_bytes,omitempty"`
	MimeType         string     `json:"mime_type,omitempty"`
	ScanStatus       string     `json:"scan_status"` // pending | clean | infected
	Visibility       string     `json:"visibility"`  // parties_and_staff | staff_only
	VisibilityReason string     `json:"visibility_reason,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
}

// Message is one post in a case thread. Offer is a structured proposal.
type Message struct {
	ID        uuid.UUID       `json:"id"`
	CaseID    uuid.UUID       `json:"-"`
	AuthorID  uuid.UUID       `json:"author_id"`
	Party     string          `json:"party"`
	Body      string          `json:"body"`
	Offer     json.RawMessage `json:"offer,omitempty"`
	CreatedAt time.Time       `json:"created_at"`
}

// Decision is an append-only ruling on a case (table dispute.decisions).
type Decision struct {
	ID             uuid.UUID
	CaseID         uuid.UUID
	Stage          string // initial | appeal
	DecidedBy      *uuid.UUID
	DecidedVia     string // agreement | deterministic_rule | moderator | admin | superadmin
	Outcome        string
	Rationale      string
	RuleID         string
	SecondApprover *uuid.UUID // four-eyes (D9)
	Amount         *big.Int   // post_release staff ruling: what the buyer gets back; nil otherwise
	PolicyVersion  string
	CreatedAt      time.Time
	// Research metric (spec §1.4): the AI recommendation in force when a
	// human decided, and whether they agreed. Never an input to the decision.
	AIAnalysisID *uuid.UUID
	AIAgreed     *bool
}

// Analysis is one machine look at a case (table dispute.analyses): the rule
// engine over asset-worker's re-check, or an AI recommendation. Confidence is
// shown to staff only; no code path acts on it (D1).
type Analysis struct {
	ID             uuid.UUID       `json:"id"`
	CaseID         uuid.UUID       `json:"-"`
	Source         string          `json:"source"` // deterministic_rules | ai | verifier
	ModelVersion   string          `json:"model_version"`
	InputHash      []byte          `json:"input_hash"`
	Recommendation string          `json:"recommendation"`
	Confidence     *float64        `json:"confidence,omitempty"`
	Findings       json.RawMessage `json:"findings"`
	CreatedAt      time.Time       `json:"created_at"`
}

// Appeal is one party's appeal of a ruling (one per party per case): the
// reason and the evidence added after the ruling, for the admin reviewing it.
type Appeal struct {
	ID             uuid.UUID
	CaseID         uuid.UUID
	AppellantID    uuid.UUID
	Party          string
	Reason         string
	NewEvidenceIDs []uuid.UUID
	ReviewerID     *uuid.UUID
	CreatedAt      time.Time
}

// BuyerHistory is a buyer's other order disputes since a date, for the staff
// member deciding a case (B4.2, eBay's "pattern of excessive requests"). It is
// read by a person only: nothing decides on it (D1).
type BuyerHistory struct {
	Since          time.Time `json:"since"`
	Opened         int       `json:"opened"`          // order disputes the buyer opened, this case excluded
	Upheld         int       `json:"upheld"`          // closed in the buyer's favour (ruling or the seller's agreement)
	Rejected       int       `json:"rejected"`        // closed for the seller by a ruling (not by the buyer accepting a fix)
	Withdrawn      int       `json:"withdrawn"`       // the buyer withdrew
	Open           int       `json:"open"`            // still running
	AbusiveStrikes int       `json:"abusive_strikes"` // active buyer_abusive_dispute strikes
}

// AnchorBatch is one Merkle root of case events written to the chain
// (spec §8): blockchain-service sends it as the data of a 0-value self-transfer.
type AnchorBatch struct {
	ID          uuid.UUID
	MerkleRoot  []byte
	LeafCount   int
	Status      string // PENDING | ANCHORED | FAILED
	Attempts    int
	RequestedAt time.Time
	LastError   string
	ChainID     int64
	TxHash      string
	BlockNumber int64
	AnchoredBy  string // the anchor address that sent the tx
	AnchoredAt  *time.Time
}
