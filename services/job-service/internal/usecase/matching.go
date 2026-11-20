package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Persisted AI matching (ADR-058). job-service decides when a job needs matching again: the
// hash of exactly what the ranker reads. Fields the ranker ignores (budget, deadline, category,
// level) never change it, so editing them keeps the stored result.

// matchTopK is how many freelancers a stored result keeps.
const matchTopK = 10

// MatchInput is the ranker payload of job.match_requested and the input of its hash.
type MatchInput struct {
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Skills      []string `json:"skills"`
	TopK        int      `json:"top_k"`
}

// matchInputOf builds the ranker payload of j. An nda job sends its public summary, never its
// description: nda details never leave job-service in a message (HANDOVER rule 29, D5).
func matchInputOf(j *entity.Job) MatchInput {
	text := j.Description
	if j.Visibility == visNDA {
		text = j.Summary
	}
	skills := make([]string, len(j.Skills))
	for i, s := range j.Skills {
		skills[i] = strings.ToLower(strings.TrimSpace(s))
	}
	slices.Sort(skills)
	return MatchInput{Title: j.Title, Description: text, Skills: slices.Compact(skills), TopK: matchTopK}
}

// Hash is the lowercase hex sha256 of m's JSON.
func (m MatchInput) Hash() string {
	b, _ := json.Marshal(m) // strings and an int: cannot fail
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

// matchRequest is the payload of job.match_requested. It is not a jobEvent: only ai-service reads
// it, and Description follows matchInputOf (an nda job's summary, never its description).
type matchRequest struct {
	EventID        uuid.UUID `json:"event_id"`
	SchemaVersion  int       `json:"schema_version"`
	JobID          uuid.UUID `json:"job_id"`
	InputHash      string    `json:"input_hash"`
	Title          string    `json:"title"`
	Description    string    `json:"description"`
	RequiredSkills []string  `json:"required_skills"`
	TopK           int       `json:"top_k"`
	OccurredAt     time.Time `json:"occurred_at"`
}

// requestMatching asks ai-service to rank freelancers for j, in tx, when j's ranker input differs
// from the latest requested one (or force, for "Run again"). Otherwise the stored result stands.
func requestMatching(ctx context.Context, tx *repository.Tx, j *entity.Job, now time.Time, force bool) error {
	in := matchInputOf(j)
	hash := in.Hash()
	if !force {
		cur, err := tx.JobMatches(ctx, j.ID)
		if err != nil {
			return fmt.Errorf("requestMatching: %w", err)
		}
		if cur != nil && cur.InputHash == hash {
			return nil
		}
	}
	if err := tx.RequestMatches(ctx, j.ID, hash, now); err != nil {
		return fmt.Errorf("requestMatching: %w", err)
	}
	payload, err := json.Marshal(matchRequest{EventID: uuid.New(), SchemaVersion: eventSchemaVersion, JobID: j.ID,
		InputHash: hash, Title: in.Title, Description: in.Description, RequiredSkills: in.Skills, TopK: in.TopK,
		OccurredAt: now.UTC()})
	if err != nil {
		return fmt.Errorf("requestMatching: %w", err)
	}
	if err = tx.Enqueue(ctx, queue.ExchangePlatformEvents, TopicMatchRequested, payload); err != nil {
		return fmt.Errorf("requestMatching: %w", err)
	}
	return nil
}

// matchedEvent is the payload of job.matched from ai-service.
type matchedEvent struct {
	JobID           uuid.UUID       `json:"job_id"`
	InputHash       string          `json:"input_hash"`
	RetrievalMethod string          `json:"retrieval_method"`
	Matches         json.RawMessage `json:"matches"`
	Error           string          `json:"error"`
}

// OnJobMatched stores ai-service's answer when it is for the job's latest requested input. An
// answer for an older input (the job was edited meanwhile) is acknowledged and dropped.
func (u *JobUsecase) OnJobMatched(ctx context.Context, body []byte) error {
	var ev matchedEvent
	if err := json.Unmarshal(body, &ev); err != nil {
		return fmt.Errorf("JobUsecase.OnJobMatched: %w: %v", queue.ErrPermanent, err)
	}
	if ev.JobID == uuid.Nil || ev.InputHash == "" {
		return fmt.Errorf("JobUsecase.OnJobMatched: %w: job_id and input_hash are required", queue.ErrPermanent)
	}
	matches := ev.Matches
	if len(matches) == 0 || string(matches) == "null" {
		matches = json.RawMessage("[]")
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		_, err := tx.StoreMatches(ctx, ev.JobID, ev.InputHash, ev.RetrievalMethod, matches, ev.Error, u.now())
		return err
	})
	if err != nil {
		return fmt.Errorf("JobUsecase.OnJobMatched: %w", err)
	}
	return nil
}

// MatchesView is what the owner's AI Matching page reads. Status "none" means the job has no
// stored result yet (published before ADR-058); Stale means the job was edited and the shown
// matches are for its previous input while the new run is pending.
type MatchesView struct {
	Status          string          `json:"status"`
	Stale           bool            `json:"stale"`
	RetrievalMethod string          `json:"retrieval_method"`
	Matches         json.RawMessage `json:"matches"`
	RequestedAt     *time.Time      `json:"requested_at"`
	MatchedAt       *time.Time      `json:"matched_at"`
}

func viewOf(m *entity.JobMatches) *MatchesView {
	if m == nil {
		return &MatchesView{Status: "none", Matches: json.RawMessage("[]")}
	}
	at := m.RequestedAt
	return &MatchesView{Status: m.Status, Stale: m.ResultHash != "" && m.ResultHash != m.InputHash,
		RetrievalMethod: m.RetrievalMethod, Matches: m.Matches, RequestedAt: &at, MatchedAt: m.MatchedAt}
}

// Matches returns the stored matching result of the viewer's own job, also once it is closed.
func (u *JobUsecase) Matches(ctx context.Context, v Viewer, jobID uuid.UUID) (*MatchesView, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) || err == nil && j.ClientID != v.AccountID {
		return nil, fmt.Errorf("JobUsecase.Matches: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Matches: %w", err)
	}
	m, err := u.store.JobMatches(ctx, jobID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Matches: %w", err)
	}
	return viewOf(m), nil
}

// RefreshMatches runs matching again for the viewer's open job with its current input ("Run
// again"), e.g. to pick up freelancers who registered after the last run.
func (u *JobUsecase) RefreshMatches(ctx context.Context, v Viewer, jobID uuid.UUID) (*MatchesView, error) {
	var out *MatchesView
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		if j.Status != statusOpen {
			return ErrInvalidState
		}
		if err = requestMatching(ctx, tx, j, u.now(), true); err != nil {
			return err
		}
		m, err := tx.JobMatches(ctx, jobID)
		out = viewOf(m)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.RefreshMatches: %w", err)
	}
	return out, nil
}
