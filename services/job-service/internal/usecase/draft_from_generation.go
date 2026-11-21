package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Draft-from-generation errors (ADR-060 §9.3).
var (
	ErrDraftsOff     = errors.New("drafts from AI generations are not configured")
	ErrOutputInvalid = errors.New("output is not a job_import result")
)

// DraftResult is what the MCP tool shows: the draft and where to review it on Prova Web.
type DraftResult struct {
	DraftID uuid.UUID `json:"draft_id"`
	Status  string    `json:"status"`
	URL     string    `json:"url"`
}

// DraftExistsError: this generation already made a draft (maybe deleted since).
type DraftExistsError struct{ Existing DraftResult }

func (e *DraftExistsError) Error() string { return "a draft already exists for this generation" }

// DraftURL opens the post-job wizard on the draft (the dashboard's ?tab=post-job&job= reload path).
func DraftURL(webBase string, id uuid.UUID) string {
	return webBase + "/?v=dashboard&role=client&tab=post-job&job=" + id.String()
}

func draftExists(ctx context.Context, tx *repository.Tx, gen uuid.UUID, webBase string) error {
	j, err := tx.JobBySourceGeneration(ctx, gen)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	st := j.Status
	if j.DeletedAt != nil {
		st = "deleted"
	}
	return &DraftExistsError{Existing: DraftResult{DraftID: j.ID, Status: st, URL: DraftURL(webBase, j.ID)}}
}

// aiField is one field of ai-service's job_import JSON (app/assist/schema.py ImportOut).
type aiField[T any] struct {
	Value  *T     `json:"value"`
	Status string `json:"status"`
}

// get returns the value the draft may use: found, or inferred where the field allows a guess.
// ADR-059 D3: budget, level and project type only when the document states them.
func (f aiField[T]) get(evidence bool) (T, bool) {
	var zero T
	if f.Value == nil || !(f.Status == "found" || (!evidence && f.Status == "inferred")) {
		return zero, false
	}
	return *f.Value, true
}

type importOut struct {
	Title          aiField[string]   `json:"title"`
	Category       aiField[string]   `json:"category"`
	ProjectType    aiField[string]   `json:"project_type"`
	Level          aiField[string]   `json:"level"`
	Skills         aiField[[]string] `json:"skills"`
	Description    aiField[string]   `json:"description"`
	TargetAudience aiField[string]   `json:"target_audience"`
	BudgetMin      aiField[int64]    `json:"budget_min_vnd"`
	BudgetMax      aiField[int64]    `json:"budget_max_vnd"`
	EffortDays     aiField[int]      `json:"effort_days"`
	DurationDays   aiField[int]      `json:"duration_days"`
	NDARequired    aiField[bool]     `json:"nda_required"`
	Deliverables   []struct {
		Name   string `json:"name"`
		Status string `json:"status"`
	} `json:"deliverables"`
}

// importToInput maps only the schema's fields; everything else in the output is ignored.
func importToInput(output string) (JobInput, error) {
	var o importOut
	if err := json.Unmarshal([]byte(output), &o); err != nil || o.Title.Status == "" {
		return JobInput{}, ErrOutputInvalid
	}
	var in JobInput
	in.Title, _ = o.Title.get(false)
	in.Category, _ = o.Category.get(false)
	in.ProjectType, _ = o.ProjectType.get(true)
	in.Level, _ = o.Level.get(true)
	in.Skills, _ = o.Skills.get(false)
	in.Description, _ = o.Description.get(false)
	in.TargetAudience, _ = o.TargetAudience.get(false)
	in.EffortDays, _ = o.EffortDays.get(false)
	in.DurationDays, _ = o.DurationDays.get(false)
	lo, okLo := o.BudgetMin.get(true)
	hi, okHi := o.BudgetMax.get(true)
	if okLo || okHi {
		in.BudgetType, in.BudgetMinVND, in.BudgetMaxVND = "range", lo, hi
	}
	if nda, _ := o.NDARequired.get(false); nda {
		in.Visibility = visNDA
	}
	for _, d := range o.Deliverables {
		if d.Name != "" && d.Status != "unclear" {
			in.Deliverables = append(in.Deliverables, d.Name)
		}
	}
	return in, nil
}

// fitDraft drops values the draft rules refuse (a budget under the minimum, say) instead of
// failing a run the user already paid for: the wizard asks for them again.
func fitDraft(in JobInput) JobInput {
	in = tidy(in)
	var ve *ValidationError
	if err := ValidateDraft(in); !errors.As(err, &ve) {
		return in
	}
	for k := range ve.Fields {
		switch k {
		case "title":
			in.Title = ""
		case "category":
			in.Category = ""
		case "project_type":
			in.ProjectType = ""
		case "level":
			in.Level = ""
		case "skills":
			in.Skills = nil
		case "description":
			in.Description = ""
		case "deliverables":
			in.Deliverables = nil
		case "target_audience":
			in.TargetAudience = ""
		case "budget_type", "budget_min_vnd", "budget_max_vnd":
			in.BudgetType, in.BudgetMinVND, in.BudgetMaxVND = "", 0, 0
		case "duration_days":
			in.DurationDays = 0
		case "effort_days":
			in.EffortDays = 0
		default: // NDA fields: the wizard sets the agreement up
			in.Visibility = ""
		}
	}
	return in
}

// CreateDraftFromGeneration makes the caller's job draft from a job_import result billing
// signed (ADR-060 §9.3). Publishing stays on Prova Web.
func (u *JobUsecase) CreateDraftFromGeneration(ctx context.Context, v Viewer, receipt, output string) (*DraftResult, error) {
	if u.Receipts == nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraftFromGeneration: %w", ErrDraftsOff)
	}
	if !v.isClient() {
		return nil, fmt.Errorf("JobUsecase.CreateDraftFromGeneration: %w", ErrForbidden)
	}
	c, err := u.Receipts.Verify(receipt, output, v.AccountID, "job_import")
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraftFromGeneration: %w", err)
	}
	gen, err := uuid.Parse(c.ID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraftFromGeneration: %w", goauth.ErrReceiptInvalid)
	}
	in, err := importToInput(output)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraftFromGeneration: %w", err)
	}
	j, err := u.createDraft(ctx, v, fitDraft(in), gen)
	if errors.Is(err, repository.ErrSourceGenerationUsed) {
		// Lost a race the posting lock should prevent; report the draft that won.
		if e := u.store.InTx(ctx, func(tx *repository.Tx) error { return draftExists(ctx, tx, gen, u.WebBaseURL) }); e != nil {
			err = e
		}
	}
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraftFromGeneration: %w", err)
	}
	return &DraftResult{DraftID: j.ID, Status: j.Status, URL: DraftURL(u.WebBaseURL, j.ID)}, nil
}
