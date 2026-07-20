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
	RejectReason  string          `json:"reject_reason,omitempty"`
	SubmittedAt   time.Time       `json:"submitted_at"`
	ReviewedAt    *time.Time      `json:"reviewed_at,omitempty"`
	DocHashes     json.RawMessage `json:"-"`
}
