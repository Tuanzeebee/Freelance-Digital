package usecase

import "errors"

// Sentinel errors. The consumer acks ErrPermanent; the handler (Task 4) maps the other two to
// 400 VALIDATION_ERROR and 404 NOT_FOUND.
var (
	// ErrPermanent marks an event that retrying cannot fix (bad JSON, no recipient, unknown key).
	ErrPermanent  = errors.New("permanent: event cannot be turned into a notification")
	ErrValidation = errors.New("validation failed")
	ErrNotFound   = errors.New("not found")
)
