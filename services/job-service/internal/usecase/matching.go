package usecase

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"strings"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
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
