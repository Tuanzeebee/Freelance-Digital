package usecase

import (
	"errors"
	"fmt"
	"sort"
	"strings"

	"github.com/google/uuid"
)

// Sentinel errors. The handler maps each one to an HTTP status and error code.
var (
	ErrValidation   = errors.New("validation failed")
	ErrForbidden    = errors.New("forbidden")
	ErrNotFound     = errors.New("not found")
	ErrInvalidState = errors.New("invalid state")
	// ErrSameModerator: a moderator releasing a hold they placed themselves (ADR-062 G2).
	ErrSameModerator = errors.New("same moderator")
	// Payment record (ADR-062 G7): the milestone is confirmed or the contract cannot record payments; a
	// declaration already has its answer; one is still waiting; three were made.
	ErrPaymentClosed         = errors.New("payment closed")
	ErrDeclarationAnswered   = errors.New("declaration answered")
	ErrDeclarationOpen       = errors.New("declaration open")
	ErrDeclarationsExhausted = errors.New("declarations exhausted")
	ErrAttachmentsPending    = errors.New("attachments still pending")
	ErrAttachmentLimit       = errors.New("attachment limit reached")
	ErrPostingBlocked        = errors.New("posting blocked")
	ErrRateLimited           = errors.New("rate limited")
	ErrScanUnavailable       = errors.New("scanner unavailable")
	ErrUploadMismatch        = errors.New("uploaded object does not match declaration")
	ErrOwnJob                = errors.New("cannot apply to own job")
	ErrAlreadyApplied        = errors.New("already applied")
	ErrNDARequired           = errors.New("nda not accepted")
	ErrNDAChanged            = errors.New("nda changed")
	// ADR-014
	ErrNDAFileScanning = errors.New("nda file still scanning")
	ErrNDAFileRejected = errors.New("nda file rejected")
	ErrNDAUnchanged    = errors.New("nda unchanged")
	ErrNDAVersionTaken = errors.New("nda version exists")
	// Wave 1
	ErrInvitationLimit = errors.New("invitation limit reached")
	ErrJobChanged      = errors.New("job changed since that revision")
	// Wave 2 (contracts)
	ErrContractExists      = errors.New("the job already has a live contract")
	ErrContractChanged     = errors.New("contract changed since that version")
	ErrPartyInfoRequired   = errors.New("both parties must fill in their legal identity first")
	ErrNDALockedByContract = errors.New("nda locked by a sent contract")
	ErrAlreadyResponded    = errors.New("the termination already has a response")
	ErrTerminatedOnJob     = errors.New("former contractor of this job")
	// Wave 2 part B (task boards)
	ErrBoardExists    = errors.New("the contract already has a board")
	ErrBoardLocked    = errors.New("the board is read-only: the contract has ended")
	ErrColumnNotEmpty = errors.New("the column still has cards")
	// Deliveries (docs/planning/delivery-milestone 05 §4)
	ErrRevisionsExhausted = errors.New("no revision requests left for this milestone")
	ErrAlreadyReviewed    = errors.New("the delivery already has a decision")
	ErrReviewWindowClosed = errors.New("the review period has ended")
	ErrContractCompleted  = errors.New("the contract is completed")
	ErrStrikeReviewed     = errors.New("the file already has a false positive mark")
	ErrFileExpired        = errors.New("the file's retention ended; its hash remains")
)

// InvitationLimitError is a batch of invitations that would pass the per-job limits; DailyLeft and
// TotalLeft are what the job can still send. Always returned as *InvitationLimitError; it matches
// ErrInvitationLimit via errors.Is.
type InvitationLimitError struct{ DailyLeft, TotalLeft int }

func (e *InvitationLimitError) Error() string {
	return fmt.Sprintf("invitation limit: %d left today, %d left for the job", e.DailyLeft, e.TotalLeft)
}

func (e *InvitationLimitError) Is(target error) bool { return target == ErrInvitationLimit }

// NDAFileRejectedError is a PDF NDA the scan refused; Reason is its reject_reason.
// Always returned as *NDAFileRejectedError; it matches ErrNDAFileRejected via errors.Is.
type NDAFileRejectedError struct{ Reason string }

func (e *NDAFileRejectedError) Error() string { return "nda file rejected: " + e.Reason }

func (e *NDAFileRejectedError) Is(target error) bool { return target == ErrNDAFileRejected }

// NDAVersionExistsError is new NDA content that equals an earlier version of the job.
// Always returned as *NDAVersionExistsError; it matches ErrNDAVersionTaken via errors.Is.
type NDAVersionExistsError struct{ Version int }

func (e *NDAVersionExistsError) Error() string {
	return fmt.Sprintf("nda content equals version %d", e.Version)
}

func (e *NDAVersionExistsError) Is(target error) bool { return target == ErrNDAVersionTaken }

// ValidationError carries one short English message per JSON field name.
// Always returned as *ValidationError; it matches ErrValidation via errors.Is.
type ValidationError struct{ Fields map[string]string }

func (e *ValidationError) Error() string {
	keys := make([]string, 0, len(e.Fields))
	for k := range e.Fields {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, len(keys))
	for i, k := range keys {
		parts[i] = k + ": " + e.Fields[k]
	}
	return "validation failed: " + strings.Join(parts, "; ")
}

func (e *ValidationError) Is(target error) bool { return target == ErrValidation }

// PendingError lists the attachments that are still waiting for a scan verdict.
// Always returned as *PendingError; it matches ErrAttachmentsPending via errors.Is.
type PendingError struct{ IDs []uuid.UUID }

func (e *PendingError) Error() string {
	return fmt.Sprintf("attachments still pending: %d file(s)", len(e.IDs))
}

func (e *PendingError) Is(target error) bool { return target == ErrAttachmentsPending }
