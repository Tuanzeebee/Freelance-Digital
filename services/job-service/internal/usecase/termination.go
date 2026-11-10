package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Terminating a signed contract (plan 2026-10-22-dot3-phan-b, Q1-Q7). Before signing a contract is
// cancelled or declined as before; once signed either party ends it here, at once, with a reason code
// and an explanation, and the other party may answer once. Both texts are append-only evidence
// (job.contract_termination_notes) in the contract's hash chain.

// contractTerminated is the status of a signed contract one party ended.
const contractTerminated = "terminated"

// Termination note kinds.
const (
	noteTermination = "termination"
	noteResponse    = "response"
)

// maxTerminationText bounds an explanation or a reply.
const maxTerminationText = 500

// terminationReasons are the reason codes each party may give (Q5): the client also has late and quality.
var terminationReasons = map[string][]string{
	partyFreelancer: {"personal", "out_of_scope", "unreachable", "other"},
	partyClient:     {"personal", "out_of_scope", "unreachable", "late", "quality", "other"},
}

// validateTermination checks a termination: a reason code of role's list and a 1-500 character
// explanation without control or format characters, like every text of a contract.
func validateTermination(role, code, explanation string) error {
	c := &checker{f: map[string]string{}, publish: true}
	if !slices.Contains(terminationReasons[role], code) {
		c.fail("reason_code", "must be one of: "+strings.Join(terminationReasons[role], ", "))
	}
	c.signed("explanation", explanation, 1, maxTerminationText)
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// TerminationView is how a terminated contract ended, for its two parties and moderators.
type TerminationView struct {
	ByRole      string               `json:"by_role"`
	ReasonCode  string               `json:"reason_code"`
	Explanation string               `json:"explanation"`
	At          time.Time            `json:"at"`
	Response    *TerminationResponse `json:"response"` // nil until the other party answers
}

// TerminationResponse is the other party's one answer to a termination.
type TerminationResponse struct {
	Role string    `json:"role"`
	Text string    `json:"text"`
	At   time.Time `json:"at"`
}

// terminationView builds the view from a contract's notes (nil without a termination note).
func terminationView(notes []entity.TerminationNote) *TerminationView {
	var out *TerminationView
	for _, n := range notes {
		if n.Kind == noteTermination {
			out = &TerminationView{ByRole: n.Role, ReasonCode: n.ReasonCode, Explanation: n.Text, At: n.At}
		}
	}
	if out == nil {
		return nil
	}
	for _, n := range notes {
		if n.Kind == noteResponse {
			out.Response = &TerminationResponse{Role: n.Role, Text: n.Text, At: n.At}
		}
	}
	return out
}

// Terminate ends a signed contract at once (Q4): either party, a reason of their list and an
// explanation. In one transaction, under the job and contract locks: the contract becomes terminated,
// its status change and the note are logged, the freelancer's proposal is withdrawn (no
// job.proposal_withdrawn: the client hears of the termination) and the other party gets
// job.contract_terminated, with job.board_changed so open boards lock. The job stays closed as hired until its client reopens it. Terminating a
// terminated contract again returns it unchanged, whoever asks; a completed one is ErrContractCompleted.
//
// Deliveries (D2b, D2c): under a template with an auto-accept clause, every delivery already past its
// review deadline is first accepted by the system in the same transaction, as the round would have done.
// When that leaves every milestone accepted the contract is completed, not terminated: the catch-up is
// committed and the caller gets ErrContractCompleted. contract-v1 has no clause, so this never applies to it.
func (u *ContractUsecase) Terminate(ctx context.Context, v Viewer, id uuid.UUID, reasonCode, explanation string) (*ContractView, error) {
	reasonCode, explanation = strings.TrimSpace(reasonCode), strings.TrimSpace(explanation)
	completedByCatchUp := false
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		role := contractRole(c, &v)
		switch {
		case role == "":
			return ErrNotFound
		case role == roleModerator:
			return ErrForbidden
		case c.Status == contractTerminated:
			return nil
		case c.Status == contractCompleted:
			return ErrContractCompleted
		case c.Status != contractSigned:
			return ErrInvalidState
		}
		if err := validateTermination(role, reasonCode, explanation); err != nil {
			return err
		}
		now := u.now()
		if _, err := autoAcceptOverdue(ctx, tx, j, c, now); err != nil {
			return err
		}
		if c.Status == contractCompleted {
			completedByCatchUp = true
			return nil // commit the catch-up; nothing is terminated
		}
		c.TerminatedBy, c.TerminationReason, c.ClosedAt = role, reasonCode, ptr(now)
		if err := setStatus(ctx, tx, c, contractTerminated, role, reasonCode, now); err != nil {
			return err
		}
		if err := tx.SaveContract(ctx, c); err != nil {
			return err
		}
		if err := tx.InsertTerminationNote(ctx, &entity.TerminationNote{ID: uuid.New(), ContractID: c.ID, Kind: noteTermination,
			Role: role, AccountID: v.AccountID, ReasonCode: reasonCode, Text: explanation, At: now}); err != nil {
			return err
		}
		p, err := tx.LockProposal(ctx, c.ProposalID)
		if err != nil {
			return err
		}
		if p.Status != proposalWithdrawn {
			p.Status, p.WithdrawnAt, p.UpdatedAt = proposalWithdrawn, ptr(now), now
			if err := tx.SaveProposal(ctx, p); err != nil {
				return err
			}
		}
		if err := enqueueJobEvent(ctx, tx, TopicContractTerminated, contractEvent(c, j.Title, otherParty(c, role))); err != nil {
			return err
		}
		// the board is read-only from now on: open board screens of both parties reload (a signal, no bell)
		return enqueueJobEvent(ctx, tx, TopicBoardChanged, boardChangedEvent(c))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Terminate: %w", err)
	}
	if completedByCatchUp {
		return nil, fmt.Errorf("ContractUsecase.Terminate: %w", ErrContractCompleted)
	}
	return u.Get(ctx, &v, id)
}

// RespondToTermination records the one answer of the party a termination was made against (Q6) and tells
// the party who terminated. A second answer is ErrAlreadyResponded.
func (u *ContractUsecase) RespondToTermination(ctx context.Context, v Viewer, id uuid.UUID, text string) (*ContractView, error) {
	text = strings.TrimSpace(text)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		role := contractRole(c, &v)
		switch {
		case role == "":
			return ErrNotFound
		case role == roleModerator:
			return ErrForbidden
		case c.Status != contractTerminated:
			return ErrInvalidState
		case role == c.TerminatedBy:
			return ErrForbidden
		}
		ch := &checker{f: map[string]string{}, publish: true}
		if ch.signed("text", text, 1, maxTerminationText); len(ch.f) > 0 {
			return &ValidationError{Fields: ch.f}
		}
		err := tx.InsertTerminationNote(ctx, &entity.TerminationNote{ID: uuid.New(), ContractID: c.ID, Kind: noteResponse,
			Role: role, AccountID: v.AccountID, Text: text, At: u.now()})
		if errors.Is(err, repository.ErrNoteExists) {
			return ErrAlreadyResponded
		}
		if err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicContractTerminationResponse, contractEvent(c, j.Title, otherParty(c, role)))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.RespondToTermination: %w", err)
	}
	return u.Get(ctx, &v, id)
}
