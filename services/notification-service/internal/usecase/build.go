// Package usecase turns platform events into stored notifications and serves them back.
package usecase

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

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

	// Wave 1 (spec 2026-10-20-dot1 §3); the kind is the routing key.
	TopicProposalRejected  = "job.proposal_rejected"
	TopicInvitationCreated = "job.invitation_created"
	TopicJobUpdated        = "job.updated"
	TopicNDAVersionCreated = "job.nda_version_created"

	// Wave 2 contracts (spec 2026-10-21-dot2 D12); the kind is the routing key and the recipients are
	// named by job-service in recipient_ids.
	TopicContractSent        = "job.contract_sent"
	TopicContractChanged     = "job.contract_changed"
	TopicContractPartySigned = "job.contract_party_signed"
	TopicContractSigned      = "job.contract_signed"
	TopicContractDeclined    = "job.contract_declined"
	TopicContractCancelled   = "job.contract_cancelled"

	// Wave 2 part B (plan 2026-10-21-dot2-phan-b, B13): a board changed. It makes no notification, only a
	// Signal for the board screens the two parties have open.
	TopicBoardChanged = "job.board_changed"

	// Đợt 3 part B (plan 2026-10-22-dot3-phan-b, Q16): a signed contract terminated and the other party's
	// one reply, as contract events; a job closed as hired open again, to its live applicants.
	TopicContractTerminated          = "job.contract_terminated"
	TopicContractTerminationResponse = "job.contract_termination_response"
	TopicJobReopened                 = "job.reopened"

	// Đợt 3 part C (plan 2026-10-22-dot3-phan-c, Q9): the freelancer's start plan and progress updates to
	// the client; a reminder (level 1) to the freelancer and a warning (levels 2-3) to both, as contract
	// events with the reminder kind, its level and the milestone.
	TopicContractStartPlanned = "job.contract_start_planned"
	TopicContractProgress     = "job.contract_progress"
	TopicContractReminder     = "job.contract_reminder"
	TopicContractOverdue      = "job.contract_overdue"

	// Deliveries (docs/planning/delivery-milestone 05 §5, schema_version 2): a submission to the client,
	// a revision request to the freelancer, an acceptance (auto: by the system, to both) and the contract
	// completed, to both. The milestone and the submission number come along, never a note or a reason.
	TopicDeliverySubmitted         = "job.delivery_submitted"
	TopicDeliveryRevisionRequested = "job.delivery_revision_requested"
	TopicDeliveryAccepted          = "job.delivery_accepted"
	TopicContractCompleted         = "job.contract_completed"
	// milestone payment records (ADR-062 G10): the other party is told, with the milestone only
	TopicPaymentDeclared  = "job.payment_declared"
	TopicPaymentConfirmed = "job.payment_confirmed"
	TopicPaymentContested = "job.payment_contested"

	// Plans (ADR-048 §8), published by billing-service; the kind is the routing key.
	TopicRenewalDue            = "billing.renewal_due"
	TopicSubscriptionActivated = "billing.subscription.activated"
	TopicSubscriptionExpired   = "billing.subscription.expired"
	TopicPaymentMismatch       = "billing.payment_mismatch"
	// ADR-054: testnet wallet top-ups.
	TopicTopupSent   = "wallet.topup.sent"
	TopicTopupFailed = "wallet.topup.failed"
)

// SignalBoardChanged is the socket message type of a board change.
const SignalBoardChanged = "board.changed"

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
	// wave 1
	FreelancerID  uuid.UUID   `json:"freelancer_id"`
	FreelancerIDs []uuid.UUID `json:"freelancer_ids"`
	ChangedFields []string    `json:"changed_fields"`
	Important     bool        `json:"important"`
	Version       int         `json:"version"`
	RecipientIDs  []uuid.UUID `json:"recipient_ids"`
	// wave 2
	ContractID uuid.UUID `json:"contract_id"`
	// Đợt 3 part C
	Reminder     string `json:"reminder"`
	Level        int    `json:"level"`
	MilestoneSeq int    `json:"milestone_seq"`
	// deliveries
	DeliveryVersion int   `json:"delivery_version"`
	Auto            *bool `json:"auto"`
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
	case TopicProposalRejected, TopicInvitationCreated, TopicJobUpdated, TopicNDAVersionCreated, TopicJobReopened:
		out, err = dot1Notifications(routingKey, payload)
	case TopicContractSent, TopicContractChanged, TopicContractPartySigned, TopicContractSigned,
		TopicContractDeclined, TopicContractCancelled, TopicContractTerminated, TopicContractTerminationResponse,
		TopicContractStartPlanned, TopicContractProgress, TopicContractReminder, TopicContractOverdue,
		TopicDeliverySubmitted, TopicDeliveryRevisionRequested, TopicDeliveryAccepted, TopicContractCompleted,
		TopicPaymentDeclared, TopicPaymentConfirmed, TopicPaymentContested:
		out, err = contractNotifications(routingKey, payload)
	case TopicDisputeOpened, TopicDisputeSellerResponded, TopicDisputeEscalated, TopicDisputeDecided,
		TopicDisputeAppealed, TopicDisputeResolved, TopicDisputeWithdrawn,
		TopicViolationFrozen, TopicViolationUnfrozen, TopicViolationRejected, TopicViolationEnforced,
		TopicViolationClosed, TopicViolationRestored:
		out, err = caseNotifications(routingKey, payload)
	case TopicTopupSent, TopicTopupFailed:
		out, err = buildTopup(routingKey, payload)
	case TopicRenewalDue, TopicSubscriptionActivated, TopicSubscriptionExpired, TopicPaymentMismatch:
		out, err = billingNotifications(routingKey, payload)
	case TopicBoardChanged: // a signal, not a notification: see BuildSignals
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

// dot1Notifications maps the wave 1 job events: a rejection tells the freelancer, an invitation each
// invited freelancer, an edit or a reopening each live applicant (which fields, and whether they must
// reconfirm), a new NDA version each signer and applicant. Values only, never the content (spec 2026-10-20-dot1 D15).
func dot1Notifications(kind string, payload []byte) ([]entity.Notification, error) {
	var p jobPayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	data := func() map[string]any { return map[string]any{"job_id": p.JobID.String(), "job_title": p.JobTitle} }
	var to []uuid.UUID
	extra := map[string]any{}
	switch kind {
	case TopicProposalRejected:
		if p.FreelancerID == uuid.Nil {
			return nil, errors.New("no freelancer_id")
		}
		to = []uuid.UUID{p.FreelancerID}
	case TopicInvitationCreated:
		to = p.FreelancerIDs
	case TopicJobUpdated, TopicJobReopened: // a reopening that moved the deadline asks to reconfirm too
		to = p.ApplicantIDs
		extra["fields"] = strings.Join(p.ChangedFields, ",")
		extra["important"] = ""
		if p.Important {
			extra["important"] = "1"
		}
	case TopicNDAVersionCreated:
		to = p.RecipientIDs
		extra["version"] = strconv.Itoa(p.Version)
	}
	out := make([]entity.Notification, 0, len(to))
	for _, id := range to {
		d := data()
		for k, v := range extra {
			d[k] = v
		}
		out = append(out, entity.Notification{RecipientID: id, Kind: kind, Data: d})
	}
	return out, nil
}

// contractNotifications tells each recipient that the contract is at a version; never its terms,
// amounts or the parties' legal identity (spec 2026-10-21-dot2 D12). A reminder or a warning also names
// its kind, level and milestone (0 for none), never a date or a note (plan 2026-10-22-dot3-phan-c, Q9).
// A delivery event names its milestone and submission number, and an acceptance whether the system made
// it ("auto" = "1"), never the note, the reason, a link or a file name.
func contractNotifications(kind string, payload []byte) ([]entity.Notification, error) {
	var p jobPayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	if p.ContractID == uuid.Nil {
		return nil, errors.New("no contract_id")
	}
	reminder := kind == TopicContractReminder || kind == TopicContractOverdue
	if reminder && p.Reminder == "" {
		return nil, errors.New("no reminder")
	}
	delivery := kind == TopicDeliverySubmitted || kind == TopicDeliveryRevisionRequested || kind == TopicDeliveryAccepted
	if delivery && (p.MilestoneSeq < 1 || p.DeliveryVersion < 1) {
		return nil, errors.New("no milestone_seq or delivery_version")
	}
	// a payment event names its milestone only: never the method, reference, amount, note or reason
	payment := kind == TopicPaymentDeclared || kind == TopicPaymentConfirmed || kind == TopicPaymentContested
	if payment && p.MilestoneSeq < 1 {
		return nil, errors.New("no milestone_seq")
	}
	out := make([]entity.Notification, 0, len(p.RecipientIDs))
	for _, id := range p.RecipientIDs {
		data := map[string]any{
			"job_id": p.JobID.String(), "job_title": p.JobTitle, "contract_id": p.ContractID.String(), "version": strconv.Itoa(p.Version),
		}
		if reminder {
			data["reminder"], data["level"], data["milestone_seq"] = p.Reminder, strconv.Itoa(p.Level), strconv.Itoa(p.MilestoneSeq)
		}
		if delivery {
			data["milestone_seq"], data["delivery_version"] = strconv.Itoa(p.MilestoneSeq), strconv.Itoa(p.DeliveryVersion)
		}
		if payment {
			data["milestone_seq"] = strconv.Itoa(p.MilestoneSeq)
		}
		if kind == TopicDeliveryAccepted {
			data["auto"] = ""
			if p.Auto != nil && *p.Auto {
				data["auto"] = "1"
			}
		}
		out = append(out, entity.Notification{RecipientID: id, Kind: kind, Data: data})
	}
	return out, nil
}

// billingNotifications tells the account about its plan: the plan, dates and amounts only, never
// the provider, its transaction id or a reason. A payment billing matched to no invoice has no
// account; the admin queue has it, nobody is told.
func billingNotifications(kind string, payload []byte) ([]entity.Notification, error) {
	var p struct {
		AccountID uuid.UUID  `json:"account_id"`
		Plan      string     `json:"plan"`
		Kind      string     `json:"kind"`
		PeriodEnd *time.Time `json:"period_end"`
		AmountVND *int64     `json:"amount_vnd"`
		InvoiceID uuid.UUID  `json:"invoice_id"`
	}
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("payload: %w", err)
	}
	if p.AccountID == uuid.Nil {
		if kind == TopicPaymentMismatch {
			return nil, nil
		}
		return nil, errors.New("no account_id")
	}
	data := map[string]any{}
	switch kind {
	case TopicPaymentMismatch:
		data["invoice_id"] = p.InvoiceID.String()
	case TopicSubscriptionActivated:
		data["plan"], data["change"] = p.Plan, p.Kind
	default:
		data["plan"] = p.Plan
	}
	if p.PeriodEnd != nil && kind != TopicPaymentMismatch {
		data["period_end"] = p.PeriodEnd.UTC().Format(time.RFC3339)
	}
	if p.AmountVND != nil && (kind == TopicRenewalDue || kind == TopicPaymentMismatch) {
		data["amount_vnd"] = strconv.FormatInt(*p.AmountVND, 10)
	}
	return []entity.Notification{{RecipientID: p.AccountID, Kind: kind, Data: data}}, nil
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

// Signal is a live message for one user's open screens that is not stored and has no bell.
type Signal struct {
	RecipientID uuid.UUID
	ContractID  uuid.UUID
	Type        string
}

// BuildSignals maps one event to the live signals it causes: job.board_changed tells both parties of
// the contract (recipient_ids) that its board changed. Other events cause none. A bad payload or a
// missing contract_id is ErrPermanent.
func BuildSignals(exchange, routingKey string, payload []byte) ([]Signal, error) {
	if routingKey != TopicBoardChanged {
		return nil, nil
	}
	var p jobPayload
	if err := json.Unmarshal(payload, &p); err != nil {
		return nil, fmt.Errorf("usecase.BuildSignals %s: %w: payload: %v", routingKey, ErrPermanent, err)
	}
	if p.ContractID == uuid.Nil {
		return nil, fmt.Errorf("usecase.BuildSignals %s: %w: no contract_id", routingKey, ErrPermanent)
	}
	out := make([]Signal, 0, len(p.RecipientIDs))
	for _, id := range p.RecipientIDs {
		out = append(out, Signal{RecipientID: id, ContractID: p.ContractID, Type: SignalBoardChanged})
	}
	return out, nil
}

// buildTopup tells an account how its testnet top-up ended.
func buildTopup(kind string, payload []byte) ([]entity.Notification, error) {
	var p struct {
		AccountID uuid.UUID `json:"account_id"`
		TopupID   uuid.UUID `json:"topup_id"`
		ChainID   int64     `json:"chain_id"`
		AmountWei string    `json:"amount_wei"`
		Reason    string    `json:"reason"`
	}
	if err := json.Unmarshal(payload, &p); err != nil || p.AccountID == uuid.Nil || p.TopupID == uuid.Nil {
		return nil, fmt.Errorf("%w: bad %s", ErrPermanent, kind)
	}
	data := map[string]any{"topup_id": p.TopupID.String(), "chain_id": strconv.FormatInt(p.ChainID, 10), "amount_wei": p.AmountWei}
	if kind == TopicTopupFailed {
		data["reason"] = p.Reason
	}
	return []entity.Notification{{RecipientID: p.AccountID, Kind: kind, Data: data}}, nil
}
