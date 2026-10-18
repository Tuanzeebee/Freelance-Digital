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
	ErrValidation         = errors.New("validation failed")
	ErrForbidden          = errors.New("forbidden")
	ErrNotFound           = errors.New("not found")
	ErrInvalidState       = errors.New("invalid state")
	ErrAttachmentsPending = errors.New("attachments still pending")
	ErrAttachmentLimit    = errors.New("attachment limit reached")
	ErrPostingBlocked     = errors.New("posting blocked")
	ErrRateLimited        = errors.New("rate limited")
	ErrScanUnavailable    = errors.New("scanner unavailable")
	ErrUploadMismatch     = errors.New("uploaded object does not match declaration")
	ErrOwnJob             = errors.New("cannot apply to own job")
	ErrAlreadyApplied     = errors.New("already applied")
	ErrNDARequired        = errors.New("nda not accepted")
	ErrNDAChanged         = errors.New("nda changed")
)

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
