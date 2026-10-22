package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// A replacement draft (plan 2026-10-22-dot3-phan-b, Q13): after a termination and a reopening, the
// client's new draft may start from the terminated contract instead of the defaults.

// CopyFrom names the terminated contract of the same job a replacement draft copies: its rights,
// license term, territory, field and portfolio, and the milestones of MilestoneSeqs, renumbered from 1 in
// their order on that contract. No seqs: the default milestone from the proposal, as without CopyFrom.
type CopyFrom struct {
	ContractID    uuid.UUID `json:"contract_id"`
	MilestoneSeqs []int     `json:"milestone_seqs"`
}

// copySource reads what cp copies, under the job lock the caller holds (no lock of its own): the terminated contract and the
// chosen milestones with fresh ids (nil when none is chosen). Values are copied as they are; a due date
// in the past is the client's to fix, and validateContract refuses it on save and on send.
func copySource(ctx context.Context, tx *repository.Tx, jobID uuid.UUID, cp *CopyFrom) (*entity.Contract, []entity.Milestone, error) {
	// a terminated contract never changes, so it is read without a lock: no lock on another job's
	// contract, and none taken after the proposal's
	src, err := tx.ContractByID(ctx, cp.ContractID)
	if errors.Is(err, repository.ErrNotFound) || err == nil && (src.JobID != jobID || src.Status != contractTerminated) {
		return nil, nil, &ValidationError{Fields: map[string]string{"copy_from.contract_id": "must be a terminated contract of this job"}}
	}
	if err != nil {
		return nil, nil, err
	}
	ms, err := tx.Milestones(ctx, src.ID)
	if err != nil {
		return nil, nil, err
	}
	seqs := slices.Sorted(slices.Values(cp.MilestoneSeqs))
	bad := len(seqs) > maxMilestones || len(slices.Compact(slices.Clone(seqs))) != len(seqs)
	var picked []entity.Milestone
	for _, seq := range seqs {
		i := slices.IndexFunc(ms, func(m entity.Milestone) bool { return m.Seq == seq })
		if i < 0 {
			bad = true
			break
		}
		m := ms[i]
		m.ID = uuid.New()
		picked = append(picked, m)
	}
	if bad {
		return nil, nil, &ValidationError{Fields: map[string]string{"copy_from.milestone_seqs": fmt.Sprintf(
			"at most %d distinct milestones of that contract", maxMilestones)}}
	}
	return src, picked, nil
}
