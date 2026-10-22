package usecase

import (
	"context"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Access is how much of a job one viewer may read.
type Access int

const (
	AccessNone    Access = iota // the job does not exist for this viewer (404)
	AccessSummary               // an nda job not signed yet: the public part only
	AccessFull                  // everything a stranger may see (clean files only)
	AccessOwner                 // the job's client: every file that is not removed
)

// JobView.Access values.
const (
	viewFull    = "full"
	viewSummary = "summary"
)

// readAccess is the one gate for reading a job's details or files; Get and
// attachment downloads both go through it. The owner reads everything and a
// moderator reads as a stranger who signed. Anyone else reads only an open job,
// and of an nda job only the summary until their acceptance matches the job's
// current NDA hash (an older text does not count). "anonymous" reads as public in
// P0 (decision Q9). On error the access is AccessNone: callers must check err first.
func readAccess(ctx context.Context, s *repository.Store, j *entity.Job, v *Viewer) (Access, error) {
	switch {
	case v != nil && v.AccountID == j.ClientID:
		return AccessOwner, nil
	case v != nil && v.isModerator():
		return AccessFull, nil
	case j.Status == statusClosed && v != nil:
		// the freelancer of the job's signed contract keeps the brief after the job closes as hired (D9)
		hired, err := s.HiredOn(ctx, j.ID, v.AccountID)
		if err != nil {
			return AccessNone, fmt.Errorf("readAccess: %w", err)
		}
		if hired {
			return AccessFull, nil
		}
		return AccessNone, nil
	case j.Status != statusOpen:
		return AccessNone, nil
	case j.Visibility != visNDA:
		return AccessFull, nil
	case v == nil || len(j.NDAHash) == 0: // an open nda job always has a hash; without one nobody can have signed it
		return AccessSummary, nil
	}
	// the freelancer of a terminated contract reads a reopened nda job as a stranger who never signed,
	// whatever they signed before (Đợt 3 G2): the summary only
	gone, err := s.TerminatedOn(ctx, j.ID, v.AccountID)
	if err != nil {
		return AccessNone, fmt.Errorf("readAccess: %w", err)
	}
	if gone {
		return AccessSummary, nil
	}
	// compared with the job's hash as it is when the query runs (ADR-014 C3)
	ok, err := s.HasCurrentNDAAcceptance(ctx, j.ID, v.AccountID)
	if err != nil {
		return AccessNone, fmt.Errorf("readAccess: %w", err)
	}
	if ok {
		return AccessFull, nil
	}
	return AccessSummary, nil
}

// summaryView is jv as an unsigned reader may see it: no description,
// deliverables, target audience, Figma link or files. It copies the job, so the
// caller's entity stays whole.
func summaryView(jv JobView) JobView {
	j := *jv.Job
	j.Description, j.TargetAudience, j.FigmaURL, j.Deliverables = "", "", "", []string{}
	jv.Job, jv.Attachments, jv.Access = &j, []entity.Attachment{}, viewSummary
	return jv
}
