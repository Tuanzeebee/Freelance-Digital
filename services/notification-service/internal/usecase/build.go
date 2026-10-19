// Package usecase turns platform events into stored notifications and serves them back.
package usecase

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
)

// Exchanges and routing keys notification-service listens to. The job.* keys are published by
// job-service (internal/usecase/events.go there); renaming one needs a new schema_version.
const (
	ExchangeAssetEvents    = "asset.events"
	ExchangePlatformEvents = "fdasmart.events"

	TopicProposalSubmitted  = "job.proposal_submitted"
	TopicProposalWithdrawn  = "job.proposal_withdrawn"
	TopicJobClosed          = "job.closed"
	TopicDetectionCompleted = "detection.completed"
	TopicRegistryConfirmed  = "registry.confirmed"
)

// Notification kinds. The web keys its text on these (spec section 4).
const (
	kindJobClosed           = "job.closed"
	kindRemovedByModeration = "job.removed_by_moderation"
	kindDetectionCompleted  = "asset.detection_completed"
	kindRegistryConfirmed   = "asset.registry_confirmed"
)

const closedByModeration = "moderation"

// jobPayload holds the job.* fields we read. Anything else in the payload is ignored on purpose:
// data is built key by key below, so a producer that adds fields cannot leak them (spec D3).
type jobPayload struct {
	JobID        uuid.UUID   `json:"job_id"`
	JobTitle     string      `json:"job_title"`
	ClientID     uuid.UUID   `json:"client_id"`
	ProposalID   uuid.UUID   `json:"proposal_id"`
	ClosedBy     string      `json:"closed_by"`
	Reason       string      `json:"reason"`
	ApplicantIDs []uuid.UUID `json:"applicant_ids"`
}

type assetPayload struct {
	AssetID string    `json:"asset_id"`
	OwnerID uuid.UUID `json:"owner_id"`
	Verdict string    `json:"verdict"`
	Level   string    `json:"level"`
	TxHash  string    `json:"tx_hash"`
	Error   string    `json:"error"`
}

// BuildNotifications maps one event to the notifications it causes, following the table in spec
// section 3. Pure: no clock, no I/O, so it is tested without a broker or a database. A bad payload,
// a missing recipient or an unknown routing key is ErrPermanent (retrying cannot help). An event
// with nobody to tell (a job closed without applicants) is no notifications and no error.
//
// messageID is the AMQP MessageId, the producer's outbox row id; it becomes SourceEventID, which
// together with the recipient makes a redelivered event a no-op. A message without one gets the
// hex sha256 of exchange|routingKey|payload, which is the same on every redelivery.
func BuildNotifications(exchange, routingKey string, payload []byte, messageID string) ([]entity.Notification, error) {
	if messageID == "" {
		sum := sha256.Sum256([]byte(exchange + "|" + routingKey + "|" + string(payload)))
		messageID = hex.EncodeToString(sum[:])
	}
	var out []entity.Notification
	var err error
	switch routingKey {
	case TopicProposalSubmitted, TopicProposalWithdrawn:
		out, err = proposalNotifications(routingKey, payload)
	case TopicJobClosed:
		out, err = closedNotifications(payload)
	case TopicDetectionCompleted, TopicRegistryConfirmed:
		out, err = assetNotifications(routingKey, payload)
	default:
		err = errors.New("unknown routing key")
	}
	if err != nil {
		return nil, fmt.Errorf("usecase.BuildNotifications %s: %w: %v", routingKey, ErrPermanent, err)
	}
	for i := range out {
		out[i].SourceEventID = messageID
	}
	return out, nil
}

// proposalNotifications tells the job's client; the kind is the routing key.
func proposalNotifications(kind string, payload []byte) ([]entity.Notification, error) {
	var p jobPayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	if p.ClientID == uuid.Nil {
		return nil, errors.New("no client_id")
	}
	return []entity.Notification{{RecipientID: p.ClientID, Kind: kind, Data: map[string]any{
		"job_id": p.JobID.String(), "job_title": p.JobTitle, "proposal_id": p.ProposalID.String(),
	}}}, nil
}

// closedNotifications tells every applicant; a moderator's removal also tells the client, with the
// reason. Whoever closed it, applicants get the same message.
func closedNotifications(payload []byte) ([]entity.Notification, error) {
	var p jobPayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	if p.ClosedBy == closedByModeration && p.ClientID == uuid.Nil {
		return nil, errors.New("moderation close without client_id")
	}
	out := make([]entity.Notification, 0, len(p.ApplicantIDs)+1)
	for _, id := range p.ApplicantIDs {
		out = append(out, entity.Notification{RecipientID: id, Kind: kindJobClosed, Data: map[string]any{
			"job_id": p.JobID.String(), "job_title": p.JobTitle,
		}})
	}
	if p.ClosedBy == closedByModeration {
		out = append(out, entity.Notification{RecipientID: p.ClientID, Kind: kindRemovedByModeration, Data: map[string]any{
			"job_id": p.JobID.String(), "job_title": p.JobTitle, "reason": p.Reason,
		}})
	}
	return out, nil
}

// assetNotifications tells the asset's owner (spec D10).
func assetNotifications(routingKey string, payload []byte) ([]entity.Notification, error) {
	var p assetPayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	if p.OwnerID == uuid.Nil {
		return nil, errors.New("no owner_id")
	}
	n := entity.Notification{RecipientID: p.OwnerID}
	if routingKey == TopicDetectionCompleted {
		n.Kind = kindDetectionCompleted
		n.Data = map[string]any{"asset_id": p.AssetID, "verdict": p.Verdict, "level": p.Level}
	} else {
		n.Kind = kindRegistryConfirmed
		n.Data = map[string]any{"asset_id": p.AssetID, "tx_hash": p.TxHash, "error": p.Error}
	}
	return []entity.Notification{n}, nil
}
