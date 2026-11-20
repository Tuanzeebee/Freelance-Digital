package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// JobMatches is one row of job.job_matches (ADR-058): the stored AI matching result of a job.
// ResultHash, RetrievalMethod and Error read back as "" when NULL.
type JobMatches struct {
	JobID           uuid.UUID
	InputHash       string
	ResultHash      string
	Status          string // pending | ready | failed
	RetrievalMethod string
	Matches         json.RawMessage
	Error           string
	RequestedAt     time.Time
	MatchedAt       *time.Time
}

// MatchSummary is what Manage Jobs shows of a job's stored matching result (ADR-058).
type MatchSummary struct {
	Status    string     `json:"status"` // pending | ready | failed
	Count     int        `json:"count"`
	MatchedAt *time.Time `json:"matched_at"`
}
