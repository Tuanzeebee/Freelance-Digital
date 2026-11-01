package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// KYC submission statuses (kyc_submissions.status).
const (
	KYCSubPending   = "pending"
	KYCSubAIPassed  = "ai_passed"
	KYCSubAIFlagged = "ai_flagged"
	KYCSubApproved  = "approved"
	KYCSubRejected  = "rejected"
)

// KYCConsentVersion names the consent text users accept before submitting.
// Bump it whenever that text changes; the web sends the version it showed.
const KYCConsentVersion = "2026-10-30"

// KYC reject codes: the reasons a reviewer can pick. The client translates them.
const (
	KYCRejectBlurry         = "blurry"
	KYCRejectDocExpired     = "doc_expired"
	KYCRejectDocInvalid     = "doc_invalid"
	KYCRejectSelfieMismatch = "selfie_mismatch"
	KYCRejectSuspectedFake  = "suspected_fake"
	KYCRejectOther          = "other"
	KYCRejectDocInUse       = "doc_in_use"
	// KYCRejectExpired: nobody reviewed it in time. It is not the user's fault,
	// so it does not count towards the resubmission cooldown.
	KYCRejectExpired = "expired"
)

// KYC flags: what the automatic checks found. They steer a reviewer's
// attention and never decide anything by themselves (ADR-033).
const (
	KYCFlagQRUnreadable     = "qr_unreadable"
	KYCFlagDeclaredMismatch = "declared_mismatch"
	KYCFlagDocNumberReused  = "doc_number_reused"
	KYCFlagImageReused      = "image_reused"
	// KYCFlagQRUnknownFormat: a QR decoded, but not in a known ID card layout.
	KYCFlagQRUnknownFormat = "qr_unknown_format"
	// KYCFlagQRNoneDeclared: nothing decoded and the user says the card has no
	// QR. A reviewer can see from the photos whether that is true.
	KYCFlagQRNoneDeclared = "qr_none_declared"
	// KYCFlagSamePerson: a verified account has this name and birth date, which
	// catches one person using a second document. It can also be a namesake.
	KYCFlagSamePerson = "same_person"
)

// KYCSubmission mirrors `kyc_submissions` — the most sensitive PII in the
// system (§6.4). Storage keys point at the encrypted private bucket; after
// review the originals are deleted and only doc_hashes remain. OCRResult is
// stored raw and ALWAYS redacted before leaving the service.
type KYCSubmission struct {
	ID            uuid.UUID       `json:"id"`
	ProfileID     uuid.UUID       `json:"-"`
	DocType       string          `json:"doc_type"`
	FrontKey      string          `json:"-"`
	BackKey       string          `json:"-"`
	SelfieKey     string          `json:"-"`
	OCRResult     json.RawMessage `json:"-"` // expose only via redaction
	OCRConfidence *float64        `json:"ocr_confidence,omitempty"`
	Status        string          `json:"status"`
	ReviewedBy    *uuid.UUID      `json:"-"`
	RejectCode    string          `json:"reject_code,omitempty"`
	RejectReason  string          `json:"reject_reason,omitempty"`
	SubmittedAt   time.Time       `json:"submitted_at"`
	ReviewedAt    *time.Time      `json:"reviewed_at,omitempty"`
	DocHashes     json.RawMessage `json:"-"`
	// The images are deleted after review; these two facts outlive them so a
	// payout can later be matched to the verified person (ADR-033).
	VerifiedName   string     `json:"verified_name,omitempty"`
	DocExpiresOn   *time.Time `json:"doc_expires_on,omitempty"`
	ConsentVersion string     `json:"-"`
	ConsentAt      *time.Time `json:"-"`
	// ChallengeCode is what the selfie must show.
	ChallengeCode string `json:"-"`
	// ReviewData is encrypted and exists only until the review: see KYCReviewData.
	ReviewData      []byte     `json:"-"`
	DocNumberHMAC   string     `json:"-"`
	Flags           []string   `json:"-"`
	ImagesDeletedAt *time.Time `json:"-"`
}

// KYCReviewData is what a reviewer compares. It is encrypted at rest and
// cleared by the decision. The only full document number in it is the one the
// user typed; after the decision just its HMAC can remain.
type KYCReviewData struct {
	DeclaredName string `json:"declared_name"`
	DeclaredDOB  string `json:"declared_dob"`
	// Empty on submissions made before these were asked for.
	DeclaredNumber   string `json:"declared_number,omitempty"`
	DeclaredExpiry   string `json:"declared_expiry,omitempty"`
	DeclaredNoExpiry bool   `json:"declared_no_expiry,omitempty"`
	ReadName         string `json:"read_name,omitempty"`
	ReadDOB          string `json:"read_dob,omitempty"`
	ReadLast4        string `json:"read_last4,omitempty"`
	// OldNumberHMAC is the earlier CMND number the QR lists, kept for the claim at approval.
	OldNumberHMAC string `json:"old_number_hmac,omitempty"`
}

// KYCChallenge is one attempt at the live selfie: a one-time code, and the
// selfie once taken. The phone link is stored as a hash.
type KYCChallenge struct {
	ID             uuid.UUID
	ProfileID      uuid.UUID
	Code           string
	HandoffHash    string
	ConsentVersion string
	SelfieKey      string
	SelfieHash     string
	ExpiresAt      time.Time
	CapturedAt     *time.Time
	UsedAt         *time.Time
	CreatedAt      time.Time
}

// KYCDecision is what a reviewer writes onto a submission.
type KYCDecision struct {
	Status       string
	ReviewedBy   uuid.UUID
	RejectCode   string
	Reason       string
	VerifiedName string
	DocExpiresOn *time.Time
	// DocNumberHMAC is set when the reviewer typed the number; otherwise the QR gave it.
	DocNumberHMAC string
	At            time.Time
}
