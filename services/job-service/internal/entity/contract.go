package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Contract is one row of job.contracts: the current terms of the contract that hires the freelancer
// of one proposal (spec 2026-10-21-dot2). Optional numbers read back as 0 when the column is NULL.
// The handler turns the hashes into hex.
type Contract struct {
	ID                uuid.UUID `json:"id"`
	JobID             uuid.UUID `json:"job_id"`
	ProposalID        uuid.UUID `json:"proposal_id"`
	ClientID          uuid.UUID `json:"client_id"`
	FreelancerID      uuid.UUID `json:"freelancer_id"`
	Status            string    `json:"status"` // draft | sent | signed | declined | cancelled | terminated | completed
	Version           int       `json:"version"`
	Template          string    `json:"template"`
	ContractHash      []byte    `json:"-"`
	RightsKind        string    `json:"rights_kind"` // assignment | exclusive_license | non_exclusive_license
	LicenseTermMonths int       `json:"license_term_months"`
	Territory         string    `json:"territory"`
	Field             string    `json:"field"`
	Portfolio         string    `json:"portfolio"` // none | after_days | allowed
	PortfolioDays     int       `json:"portfolio_days"`
	NDAVersion        int       `json:"nda_version"` // 0: the job has no NDA
	NDAHash           []byte    `json:"-"`
	DeclineReason     string    `json:"decline_reason"`
	CancelReason      string    `json:"cancel_reason"`
	// TerminatedBy (client | freelancer) and TerminationReason (a reason code) of a terminated contract;
	// the explanation is a TerminationNote.
	TerminatedBy      string     `json:"terminated_by"`
	TerminationReason string     `json:"termination_reason"`
	SentAt            *time.Time `json:"sent_at"`
	SignedAt          *time.Time `json:"signed_at"`
	ClosedAt          *time.Time `json:"closed_at"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// Milestone is one row of job.contract_milestones. DueDate is "YYYY-MM-DD".
type Milestone struct {
	ID           uuid.UUID `json:"id"`
	Seq          int       `json:"seq"`
	Title        string    `json:"title"`
	AmountVND    int64     `json:"amount_vnd"`
	DueDate      string    `json:"due_date"`
	ReviewDays   int       `json:"review_days"`
	MaxRevisions int       `json:"max_revisions"`
	// AcceptanceCriteria: contract-v2 only (ADR-062 G11), 1-10 lines the deliveries are judged by.
	AcceptanceCriteria []string `json:"acceptance_criteria,omitempty"`
}

// BackgroundItem is a component the freelancer brings that stays theirs (or a third party's) and is
// only licensed to the client.
type BackgroundItem struct {
	Name           string `json:"name"`
	LicenseOrOwner string `json:"license_or_owner"`
}

// ContractParty is one side's legal identity (job.contract_parties): personal data that only the two
// parties and moderators read.
type ContractParty struct {
	Role       string           `json:"role"` // client | freelancer
	AccountID  uuid.UUID        `json:"account_id"`
	LegalName  string           `json:"legal_name"`
	Address    string           `json:"address"`
	Background []BackgroundItem `json:"background"`
	UpdatedAt  time.Time        `json:"updated_at"`
}

// ContractVersion is one row of job.contract_versions (append-only): a version's terms as JSON, its
// rendered text and the hash both parties sign.
type ContractVersion struct {
	ContractID    uuid.UUID       `json:"contract_id"`
	Version       int             `json:"version"`
	Terms         json.RawMessage `json:"terms"`
	DocText       string          `json:"doc_text"`
	ContractHash  []byte          `json:"-"`
	CreatedByRole string          `json:"created_by_role"`
	CreatedAt     time.Time       `json:"created_at"`
}

// ContractSignature is one row of job.contract_signatures (append-only). The hash, IP and user agent
// are evidence and never leave the service.
type ContractSignature struct {
	ContractID   uuid.UUID `json:"contract_id"`
	Version      int       `json:"version"`
	ContractHash []byte    `json:"-"`
	AccountID    uuid.UUID `json:"account_id"`
	Role         string    `json:"role"`
	SignedAt     time.Time `json:"signed_at"`
	IP           string    `json:"-"`
	UserAgent    string    `json:"-"`
}

// ChainEvent is one row of job.chain_events (append-only): one evidence row of a job or a contract,
// linked to the previous one of the same subject by hash.
type ChainEvent struct {
	ID          uuid.UUID
	SubjectType string // job | contract
	SubjectID   uuid.UUID
	Seq         int
	Kind        string
	SourceKey   string
	PayloadHash []byte
	PrevHash    []byte
	EventHash   []byte
	CreatedAt   time.Time
}

// AnchorBatch is a Merkle root of chain events and its anchor transaction (job.anchor_batches).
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
	AnchoredBy  string
	AnchoredAt  *time.Time
}

// TerminationNote is the evidence of a terminated contract (append-only): kind termination holds who
// ended it, the reason code and the explanation; kind response the other party's one answer.
type TerminationNote struct {
	ID         uuid.UUID `json:"-"`
	ContractID uuid.UUID `json:"-"`
	Kind       string    `json:"kind"` // termination | response
	Role       string    `json:"role"` // client | freelancer
	AccountID  uuid.UUID `json:"-"`
	ReasonCode string    `json:"reason_code"`
	Text       string    `json:"text"`
	At         time.Time `json:"at"`
}

// JobReopening records one reopening of a job closed as hired, after its contract was terminated.
type JobReopening struct {
	ID             uuid.UUID
	JobID          uuid.UUID
	ContractID     uuid.UUID
	ActorID        uuid.UUID
	DeadlineBefore string // "" when the job had none
	DeadlineAfter  string
	At             time.Time
}

// StartPlan is one confirmation (or edit) of the day the freelancer starts work on a signed contract
// (append-only; the newest row is the plan in force). StartDate is "YYYY-MM-DD".
type StartPlan struct {
	ID         uuid.UUID `json:"-"`
	ContractID uuid.UUID `json:"-"`
	AccountID  uuid.UUID `json:"-"`
	StartDate  string    `json:"start_date"`
	Note       string    `json:"note"`
	At         time.Time `json:"at"`
}

// ProgressUpdate is one progress note of the freelancer (append-only). ExpectedDate, "YYYY-MM-DD", is
// information only and never moves a milestone.
type ProgressUpdate struct {
	ID           uuid.UUID `json:"-"`
	ContractID   uuid.UUID `json:"-"`
	AccountID    uuid.UUID `json:"-"`
	Note         string    `json:"note"`
	ExpectedDate *string   `json:"expected_date"`
	Links        []string  `json:"links"` // up to 3 https links, never fetched (O6); [] without
	At           time.Time `json:"at"`
}

// ContractReminder is one reminder job-service sent about a signed contract (append-only). Anchor
// names what it is about ("signed", "plan:<id>", "due:<date>"); MilestoneSeq is 0 when none is meant.
type ContractReminder struct {
	ID           uuid.UUID `json:"-"`
	ContractID   uuid.UUID `json:"-"`
	Kind         string    `json:"kind"`
	Level        int       `json:"level"`
	MilestoneSeq int       `json:"milestone_seq"`
	Anchor       string    `json:"-"`
	At           time.Time `json:"at"`
}

// Delivery is one submission of a milestone by the freelancer (job.deliveries, append-only). Version counts
// the milestone's submissions from 1; ManifestHash covers the note, the links and every file (sha256, size, name).
type Delivery struct {
	ID           uuid.UUID `json:"id"`
	ContractID   uuid.UUID `json:"-"`
	MilestoneSeq int       `json:"milestone_seq"`
	Version      int       `json:"version"`
	Note         string    `json:"note"`
	Links        []string  `json:"links"`
	ManifestHash []byte    `json:"-"`
	AccountID    uuid.UUID `json:"-"`
	At           time.Time `json:"at"`
}

// DeliveryReview is the one decision on a delivery (job.delivery_reviews, append-only): accepted,
// revision_requested (with a reason) or auto_accepted (by the system, no account).
type DeliveryReview struct {
	ID         uuid.UUID  `json:"-"`
	DeliveryID uuid.UUID  `json:"-"`
	ContractID uuid.UUID  `json:"-"`
	Decision   string     `json:"decision"`
	Reason     string     `json:"reason"`
	AccountID  *uuid.UUID `json:"-"`
	At         time.Time  `json:"at"`
	// CriteriaRefs: the 1-based criteria a contract-v2 revision request says are not met; nil otherwise.
	CriteriaRefs []int `json:"criteria_refs,omitempty"`
}

// RetentionHold is one row of job.retention_holds (ADR-062 G1): while it is not released, the retention
// round keeps the contract's delivered files. Only moderators read it.
type RetentionHold struct {
	ID            uuid.UUID  `json:"id"`
	ContractID    uuid.UUID  `json:"contract_id"`
	Source        string     `json:"source"` // moderator | dispute_case
	SourceRef     string     `json:"source_ref,omitempty"`
	ReasonCode    string     `json:"reason_code"`
	ReasonText    string     `json:"reason_text"`
	PlacedBy      *uuid.UUID `json:"placed_by"`
	PlacedAt      time.Time  `json:"placed_at"`
	ReleasedAt    *time.Time `json:"released_at"`
	ReleasedBy    *uuid.UUID `json:"released_by"`
	ReleaseReason string     `json:"release_reason,omitempty"`
}

// MilestonePayment is one row of job.milestone_payments (ADR-062 G6, append-only): the client declaring a
// milestone paid, or the freelancer confirming or contesting it. Prova moves no money.
type MilestonePayment struct {
	ID            uuid.UUID  `json:"id"`
	ContractID    uuid.UUID  `json:"-"`
	MilestoneSeq  int        `json:"milestone_seq"`
	Kind          string     `json:"kind"` // declared | confirmed | contested
	AccountID     uuid.UUID  `json:"account_id"`
	DeclarationID *uuid.UUID `json:"declaration_id"`
	Method        string     `json:"method,omitempty"` // declared: bank_transfer | cash | other
	Reference     string     `json:"reference,omitempty"`
	PaidOn        string     `json:"paid_on,omitempty"` // YYYY-MM-DD
	AmountVND     int64      `json:"amount_vnd,omitempty"`
	Note          string     `json:"note,omitempty"`
	Reason        string     `json:"reason,omitempty"` // contested
	// ProofID is the transfer screenshot of an evidence row (G15), a payment_proof file of the recorder.
	ProofID *uuid.UUID `json:"proof_file_id,omitempty"`
	At      time.Time  `json:"at"`
}

// ContractPayee is where the freelancer asks to be paid (ADR-062 G16): a bank account, a bank QR image
// (QRID, a payee_qr file), or both. Append-only; the newest is current.
type ContractPayee struct {
	ID          uuid.UUID  `json:"-"`
	ContractID  uuid.UUID  `json:"-"`
	AccountID   uuid.UUID  `json:"-"`
	BankBIN     string     `json:"bank_bin,omitempty"`
	AccountNo   string     `json:"account_no,omitempty"`
	AccountName string     `json:"account_name,omitempty"`
	QRID        *uuid.UUID `json:"qr_file_id,omitempty"`
	At          time.Time  `json:"at"`
}
