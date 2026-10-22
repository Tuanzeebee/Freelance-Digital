package usecase

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// trackedFields are the job fields whose edit on an open job is recorded (spec 2026-10-20-dot1 D12), by
// their JSON names.
var trackedFields = []string{"title", "category", "project_type", "level", "skills", "description", "deliverables",
	"target_audience", "figma_url", "budget_type", "budget_min_vnd", "budget_max_vnd", "duration_days", "deadline", "summary"}

// importantFields ask the applicants to reconfirm their proposal when they change (owner answer Q2: six
// fields, a lower budget included).
var importantFields = map[string]bool{"description": true, "deliverables": true, "budget_type": true,
	"budget_min_vnd": true, "budget_max_vnd": true, "deadline": true, "duration_days": true, "skills": true}

// fieldValue is the tracked field f of j as stored; a list is never nil, so [] and nil read the same.
func fieldValue(j *entity.Job, f string) any {
	switch f {
	case "title":
		return j.Title
	case "category":
		return j.Category
	case "project_type":
		return j.ProjectType
	case "level":
		return j.Level
	case "skills":
		return nonNil(j.Skills)
	case "description":
		return j.Description
	case "deliverables":
		return nonNil(j.Deliverables)
	case "target_audience":
		return j.TargetAudience
	case "figma_url":
		return j.FigmaURL
	case "budget_type":
		return j.BudgetType
	case "budget_min_vnd":
		return j.BudgetMinVND
	case "budget_max_vnd":
		return j.BudgetMaxVND
	case "duration_days":
		return j.DurationDays
	case "deadline":
		return j.Deadline
	case "summary":
		return j.Summary
	}
	return nil
}

func nonNil(ss []string) []string {
	if ss == nil {
		return []string{}
	}
	return ss
}

// jobChanges compares the tracked fields of a job before and after an edit -> {field: [old, new]}, and whether
// any of them is important. Skills compare as a set: reordering them is no change.
func jobChanges(old, next *entity.Job) (map[string][2]any, bool) {
	changed, important := map[string][2]any{}, false
	for _, f := range trackedFields {
		a, b := fieldValue(old, f), fieldValue(next, f)
		if sameValue(f, a, b) {
			continue
		}
		changed[f] = [2]any{a, b}
		important = important || importantFields[f]
	}
	return changed, important
}

func sameValue(f string, a, b any) bool {
	x, list := a.([]string)
	if !list {
		return a == b
	}
	y := b.([]string)
	if f == "skills" {
		return slices.Equal(slices.Compact(slices.Sorted(slices.Values(x))), slices.Compact(slices.Sorted(slices.Values(y))))
	}
	return slices.Equal(x, y)
}

// recordRevision stores an edit of an open job as its next revision (D12), under the job's row lock, through
// addRevision. The live applicants are told by job.updated, which names the fields, never their values (D15).
func recordRevision(ctx context.Context, tx *repository.Tx, by uuid.UUID, old, next *entity.Job, now time.Time) error {
	rev, err := addRevision(ctx, tx, by, old, next, now)
	if err != nil || rev == nil {
		return err
	}
	ids, err := tx.ActiveApplicantIDs(ctx, next.ID)
	if err != nil || len(ids) == 0 {
		return err
	}
	return enqueueJobEvent(ctx, tx, TopicJobUpdated, jobEvent{JobID: next.ID, JobTitle: next.Title, ClientID: next.ClientID,
		Revision: rev.Revision, ChangedFields: changedFields(rev), Important: &rev.Important, ApplicantIDs: ids})
}

// addRevision stores the tracked changes from old to next as the job's next revision, nil when nothing
// tracked changed. An important one asks every live proposal that is not rejected to reconfirm against it
// (D13), the newest revision winning. It tells nobody: the caller picks the event.
func addRevision(ctx context.Context, tx *repository.Tx, by uuid.UUID, old, next *entity.Job, now time.Time) (*entity.JobRevision, error) {
	changed, important := jobChanges(old, next)
	if len(changed) == 0 {
		return nil, nil
	}
	last, err := tx.MaxRevision(ctx, next.ID)
	if err != nil {
		return nil, err
	}
	rev := entity.JobRevision{JobID: next.ID, Revision: last + 1, Changed: changed, Important: important, CreatedBy: by, CreatedAt: now}
	if err = tx.InsertRevision(ctx, &rev); err != nil {
		return nil, err
	}
	if important {
		if err = tx.FlagProposalsForReconfirm(ctx, next.ID, rev.Revision); err != nil {
			return nil, err
		}
	}
	return &rev, nil
}

// changedFields are the sorted names of the fields rev changed, never nil.
func changedFields(rev *entity.JobRevision) []string {
	if rev == nil {
		return []string{}
	}
	return slices.Sorted(maps.Keys(rev.Changed))
}

// Revisions lists a job's edits, newest first, to whoever may read its details: the owner, a moderator, and
// anyone with full access. A reader of an nda job's summary only gets ErrNDARequired, as for the details.
func (u *JobUsecase) Revisions(ctx context.Context, v *Viewer, jobID uuid.UUID) ([]entity.JobRevision, error) {
	j, access, err := u.readable(ctx, v, jobID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Revisions: %w", err)
	}
	if access == AccessSummary {
		return nil, fmt.Errorf("JobUsecase.Revisions: %w", ErrNDARequired)
	}
	// the old and new values are the job's details: logged like GET /jobs/:id, fail closed (ADR-012 Q5)
	if err := logRead(ctx, u.store, j, access, v, nil, u.now()); err != nil {
		return nil, fmt.Errorf("JobUsecase.Revisions: %w", err)
	}
	out, err := u.store.Revisions(ctx, j.ID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Revisions: %w", err)
	}
	if out == nil {
		out = []entity.JobRevision{}
	}
	return out, nil
}
