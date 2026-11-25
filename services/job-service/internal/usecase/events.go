package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Routing keys of the job events on queue.ExchangePlatformEvents. notification-service reads them
// (spec 2026-10-19-dot0-thong-bao, section 3); renaming one needs a new schema_version.
const (
	TopicProposalSubmitted = "job.proposal_submitted"
	TopicProposalWithdrawn = "job.proposal_withdrawn"
	TopicJobClosed         = "job.closed"
	// Wave 1 (spec 2026-10-20-dot1 §3).
	TopicProposalRejected  = "job.proposal_rejected"
	TopicInvitationCreated = "job.invitation_created"
	TopicJobUpdated        = "job.updated"
	TopicNDAVersionCreated = "job.nda_version_created"
	// TopicJobReopened tells the live applicants that a job closed as hired is open again (Đợt 3 B9).
	TopicJobReopened = "job.reopened"
	// Wave 2 (spec 2026-10-21-dot2 D12): each names its recipients in recipient_ids.
	TopicContractSent        = "job.contract_sent"
	TopicContractChanged     = "job.contract_changed"
	TopicContractPartySigned = "job.contract_party_signed"
	TopicContractSigned      = "job.contract_signed"
	TopicContractDeclined    = "job.contract_declined"
	TopicContractCancelled   = "job.contract_cancelled"
	TopicContractTerminated  = "job.contract_terminated"
	// TopicContractTerminationResponse carries the other party's one answer to a termination.
	TopicContractTerminationResponse = "job.contract_termination_response"
	// Wave 2 part B: a signal for open board screens, never a notification.
	TopicBoardChanged = "job.board_changed"
	// Đợt 3 part C (plan 2026-10-22-dot3-phan-c, Q9): the freelancer's start plan and progress updates to
	// the client; reminders to the freelancer (level 1) and warnings to both parties (levels 2 and 3).
	TopicContractStartPlanned = "job.contract_start_planned"
	TopicContractProgress     = "job.contract_progress"
	TopicContractReminder     = "job.contract_reminder"
	TopicContractOverdue      = "job.contract_overdue"
	// Deliveries (docs/planning/delivery-milestone, 05 §5): schema_version 2, see schemaVersionFor.
	TopicDeliverySubmitted         = "job.delivery_submitted"
	TopicDeliveryRevisionRequested = "job.delivery_revision_requested"
	TopicDeliveryAccepted          = "job.delivery_accepted"
	TopicContractCompleted         = "job.contract_completed"
	// Milestone payment record (ADR-062 G10): schema_version 2, the milestone only.
	TopicPaymentDeclared  = "job.payment_declared"
	TopicPaymentConfirmed = "job.payment_confirmed"
	TopicPaymentContested = "job.payment_contested"
	// Persisted matching (ADR-058): job.match_requested goes to ai-service, job.matched comes back.
	TopicMatchRequested = queue.TopicMatchRequested
	TopicMatched        = "job.matched"
)

// eventSchemaVersion is the schema_version of every payload below except the four delivery events, and of
// anchor.requested (chain_usecase.go), which blockchain-service reads: it stays 1.
const eventSchemaVersion = 1

// deliverySchemaVersion is the schema_version of exactly the four delivery events (D28): they add the keys
// delivery_version and auto. Reminders keep 1 even for the review reminders, which only add new values.
const deliverySchemaVersion = 2

// schemaVersionFor is the schema_version stamped on an event of routing key key.
func schemaVersionFor(key string) int {
	switch key {
	case TopicDeliverySubmitted, TopicDeliveryRevisionRequested, TopicDeliveryAccepted, TopicContractCompleted,
		TopicPaymentDeclared, TopicPaymentConfirmed, TopicPaymentContested:
		return deliverySchemaVersion
	}
	return eventSchemaVersion
}

// job.closed closed_by values.
const (
	closedByOwner      = "owner"
	closedByModeration = "moderation"
)

// jobEvent is the payload of the three job events. Only the keys the notification text needs are
// here: never the description, deliverables, audience, cover letter, price or days, because an nda
// job's details must not leave job-service in a message. The proposal events carry proposal_id and
// freelancer_id; job.closed carries closed_by, applicant_ids and, for a moderator, reason.
type jobEvent struct {
	EventID       uuid.UUID `json:"event_id"`
	SchemaVersion int       `json:"schema_version"`
	JobID         uuid.UUID `json:"job_id"`
	JobTitle      string    `json:"job_title"`
	ClientID      uuid.UUID `json:"client_id"`
	// ContractID: the contract events (wave 2); with Version and RecipientIDs, never terms or amounts.
	ContractID   uuid.UUID `json:"contract_id,omitzero"`
	ProposalID   uuid.UUID `json:"proposal_id,omitzero"`
	FreelancerID uuid.UUID `json:"freelancer_id,omitzero"`
	ClosedBy     string    `json:"closed_by,omitempty"`
	Reason       string    `json:"reason,omitempty"`
	// ApplicantIDs: nil is left out (proposal events), an empty non-nil slice is written as [] so a
	// job.closed with no applicants still has the key. closedEvent guarantees non-nil.
	ApplicantIDs []uuid.UUID `json:"applicant_ids,omitzero"`
	// FreelancerIDs: the freelancers one job.invitation_created invited.
	FreelancerIDs []uuid.UUID `json:"freelancer_ids,omitzero"`
	// job.updated: the revision, the names of the fields it changed (never their values) and whether it asks
	// for reconfirmation; a pointer, so false is still written.
	Revision      int      `json:"revision,omitempty"`
	ChangedFields []string `json:"changed_fields,omitzero"`
	Important     *bool    `json:"important,omitempty"`
	// job.nda_version_created: the new version number and who to tell; recipient_ids is [] when nobody
	// signed or applied yet, since the event is also the record of the version (D16).
	Version      int         `json:"version,omitempty"`
	RecipientIDs []uuid.UUID `json:"recipient_ids,omitzero"`
	// job.contract_reminder and job.contract_overdue: the reminder kind, its level and the milestone it is
	// about (0, left out, when none); never a date or a note.
	Reminder     string `json:"reminder,omitempty"`
	Level        int    `json:"level,omitempty"`
	MilestoneSeq int    `json:"milestone_seq,omitempty"`
	// Delivery events (schema 2): the submission's number within its milestone (version above stays the
	// contract's version) and, on job.delivery_accepted, whether the system accepted it. Never a note,
	// a reason, a link or a file name.
	DeliveryVersion int       `json:"delivery_version,omitempty"`
	Auto            *bool     `json:"auto,omitempty"`
	OccurredAt      time.Time `json:"occurred_at"`
}

// proposalEvent is the payload of job.proposal_submitted and job.proposal_withdrawn.
func proposalEvent(jobID uuid.UUID, title string, clientID uuid.UUID, p *entity.Proposal) jobEvent {
	return jobEvent{JobID: jobID, JobTitle: title, ClientID: clientID, ProposalID: p.ID, FreelancerID: p.FreelancerID}
}

// closedEvent is the payload of job.closed. reason is empty unless a moderator closed the job.
func closedEvent(j *entity.Job, closedBy, reason string, applicants []uuid.UUID) jobEvent {
	if applicants == nil {
		applicants = []uuid.UUID{}
	}
	return jobEvent{JobID: j.ID, JobTitle: j.Title, ClientID: j.ClientID, ClosedBy: closedBy, Reason: reason, ApplicantIDs: applicants}
}

// contractEvent is the payload of the job.contract_* events, telling recipients that contract c of the
// job titled title is at its current version.
func contractEvent(c *entity.Contract, title string, recipients ...uuid.UUID) jobEvent {
	return jobEvent{JobID: c.JobID, JobTitle: title, ClientID: c.ClientID, ContractID: c.ID, Version: c.Version,
		RecipientIDs: append([]uuid.UUID{}, recipients...)}
}

// boardChangedEvent is the payload of job.board_changed: ids only, to both parties of the contract.
func boardChangedEvent(c *entity.Contract) jobEvent {
	return jobEvent{JobID: c.JobID, ClientID: c.ClientID, ContractID: c.ID,
		RecipientIDs: []uuid.UUID{c.ClientID, c.FreelancerID}}
}

// enqueueJobEvent stamps ev with a fresh event id and the time and writes it to the outbox in tx, so
// the event exists exactly when the change it describes commits.
func enqueueJobEvent(ctx context.Context, tx *repository.Tx, key string, ev jobEvent) error {
	ev.EventID, ev.SchemaVersion, ev.OccurredAt = uuid.New(), schemaVersionFor(key), time.Now().UTC()
	payload, err := json.Marshal(ev)
	if err != nil {
		return fmt.Errorf("enqueueJobEvent %s: %w", key, err)
	}
	if err = tx.Enqueue(ctx, queue.ExchangePlatformEvents, key, payload); err != nil {
		return fmt.Errorf("enqueueJobEvent %s: %w", key, err)
	}
	return nil
}
