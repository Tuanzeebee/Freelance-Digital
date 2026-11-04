package usecase

import (
	"fmt"
	"slices"
	"strings"
	"time"
	_ "time/tzdata" // golang:alpine ships no zoneinfo; LoadLocation below needs the embedded copy
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// JobInput is the editable part of a job, with JSON-field-named validation keys.
type JobInput struct {
	Title, Category, ProjectType, Level, Description, TargetAudience, FigmaURL, BudgetType string
	Skills, Deliverables                                                                   []string
	BudgetMinVND, BudgetMaxVND                                                             int64
	DurationDays, EffortDays                                                               int
	Deadline                                                                               string // "YYYY-MM-DD"; may be empty in a draft
	// Confidentiality, always last: handler.jobRequest mirrors these fields and converts to JobInput by type.
	Visibility, Summary, NDAExtraTerms string
	NDAPenaltyVND                      int64
	// ADR-014: "" keeps the P0 nda-v1 text; template = NDATemplate + NDAArticles; file = NDAFileID.
	NDAMode, NDATemplate string
	NDAArticles          []entity.NDAArticle
	NDAFileID            *uuid.UUID
}

const (
	minBudgetVND = 100_000
	maxBudgetVND = 2_000_000_000
	maxDays      = 365

	minPenaltyVND = 100_000 // nda_penalty_vnd, same range as a budget
	maxPenaltyVND = 2_000_000_000

	maxSummary       = 300
	maxNDAExtraTerms = 2000

	maxNDAArticles  = 20
	maxArticleTitle = 120
	maxArticleBody  = 3000
)

var (
	categories   = []string{"design", "programming", "blockchain", "writing", "marketing", "music"}
	projectTypes = []string{"one_time", "long_term"}
	levels       = []string{"beginner", "intermediate", "expert"}
	budgetTypes  = []string{"range", "fixed"}
	visibilities = []string{visPublic, "anonymous", visNDA}

	vnLoc = func() *time.Location {
		loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
		if err != nil {
			panic("usecase: Asia/Ho_Chi_Minh: " + err.Error()) // unreachable with time/tzdata embedded
		}
		return loc
	}()
)

// ValidateDraft checks only what must hold for any stored job: upper bounds,
// enum membership of values that are set, a well-formed Figma link and date.
// ponytail: also rejects negatives and min > max, which the jobs table CHECKs
// would otherwise turn into a 500.
func ValidateDraft(in JobInput) error { return validate(in, false, time.Time{}) }

// ValidatePublish applies every rule: required fields, lower bounds and a
// deadline in (today, today+365d] where "today" is the calendar date in Vietnam.
func ValidatePublish(in JobInput, now time.Time) error { return validate(in, true, now) }

// validateNDA applies the publish rules of the NDA fields alone: a new version of an
// open job (CreateNDAVersion), whose other fields were checked when it was published.
func validateNDA(in JobInput) error {
	c := checker{f: map[string]string{}, publish: true}
	c.nda(in)
	if len(c.f) > 0 {
		return &ValidationError{Fields: c.f}
	}
	return nil
}

func validate(in JobInput, publish bool, now time.Time) error {
	c := checker{f: map[string]string{}, publish: publish}
	c.text("title", in.Title, 10, 120)
	c.enum("category", in.Category, categories)
	c.enum("project_type", in.ProjectType, projectTypes)
	c.enum("level", in.Level, levels)
	c.list("skills", in.Skills, 1, 15, 50)
	c.text("description", in.Description, 50, 5000)
	c.list("deliverables", in.Deliverables, 1, 10, 200)
	c.text("target_audience", in.TargetAudience, 0, 300)
	if strings.TrimSpace(in.FigmaURL) != "" {
		if _, err := NormalizeFigmaURL(in.FigmaURL); err != nil {
			c.fail("figma_url", "invalid Figma link")
		}
	}
	c.enum("budget_type", in.BudgetType, budgetTypes)
	c.amount("budget_min_vnd", in.BudgetMinVND, minBudgetVND, maxBudgetVND)
	c.amount("budget_max_vnd", in.BudgetMaxVND, minBudgetVND, maxBudgetVND)
	if in.BudgetMinVND > 0 && in.BudgetMaxVND > 0 && in.BudgetMinVND > in.BudgetMaxVND {
		c.fail("budget_max_vnd", "must be at least budget_min_vnd")
	}
	if publish && in.BudgetType == "fixed" && in.BudgetMinVND != in.BudgetMaxVND {
		c.fail("budget_max_vnd", "must equal budget_min_vnd for a fixed budget")
	}
	c.amount("duration_days", int64(in.DurationDays), 1, maxDays)
	if in.EffortDays < 0 || in.EffortDays > maxDays { // optional even at publish: only the AI estimate uses it
		c.fail("effort_days", fmt.Sprintf("must be between 1 and %d", maxDays))
	}
	c.deadline(in.Deadline, now)
	c.nda(in)
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// checker collects at most one message per field (the first one wins).
// In draft mode (publish=false) lower bounds and required-ness are skipped.
type checker struct {
	f       map[string]string
	publish bool
}

func (c *checker) fail(field, msg string) {
	if _, dup := c.f[field]; !dup {
		c.f[field] = msg
	}
}

// hasControl reports control characters other than newline, carriage return
// and tab. Postgres rejects NUL in text and the rest are never legitimate input.
func hasControl(s string) bool {
	return strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
	})
}

// shown is text for a field that appears next to the NDA or inside its hash (summary,
// extra terms). On top of control characters it refuses Unicode format characters
// (category Cf: right-to-left override, zero-width space, byte order mark), which
// reorder or hide the words a freelancer signs.
// ponytail: this also refuses the zero-width joiner of emoji sequences in these two fields.
func (c *checker) shown(field, v string, hi int) {
	if strings.ContainsFunc(v, func(r rune) bool { return unicode.Is(unicode.Cf, r) }) || hasControl(v) {
		c.fail(field, "contains control or invisible formatting characters")
		return
	}
	c.text(field, v, 0, hi)
}

func (c *checker) text(field, v string, lo, hi int) {
	n := utf8.RuneCountInString(strings.TrimSpace(v))
	switch {
	case hasControl(v):
		c.fail(field, "contains control characters")
	case n > hi:
		c.fail(field, fmt.Sprintf("at most %d characters", hi))
	case c.publish && n < lo:
		c.fail(field, fmt.Sprintf("at least %d characters", lo))
	}
}

func (c *checker) enum(field, v string, allowed []string) {
	switch {
	case v == "":
		if c.publish {
			c.fail(field, "required")
		}
	case !slices.Contains(allowed, v):
		c.fail(field, "must be one of: "+strings.Join(allowed, ", "))
	}
}

func (c *checker) list(field string, vs []string, loN, hiN, hiLen int) {
	switch {
	case len(vs) > hiN:
		c.fail(field, fmt.Sprintf("at most %d items", hiN))
	case c.publish && len(vs) < loN:
		c.fail(field, fmt.Sprintf("at least %d item(s)", loN))
	}
	for _, v := range vs {
		switch n := utf8.RuneCountInString(strings.TrimSpace(v)); {
		case hasControl(v):
			c.fail(field, "contains control characters")
		case n > hiLen:
			c.fail(field, fmt.Sprintf("each item at most %d characters", hiLen))
		case c.publish && n == 0:
			c.fail(field, "items must not be empty")
		}
	}
}

// amount treats 0 as "not set" in a draft; a publish needs lo <= v <= hi.
func (c *checker) amount(field string, v, lo, hi int64) {
	if v < 0 || v > hi || (c.publish && v < lo) {
		c.fail(field, fmt.Sprintf("must be between %d and %d", lo, hi))
	}
}

// nda checks the confidentiality fields. An empty visibility means public. The
// summary is required, and the penalty (Civil Code art. 418 needs an agreed
// amount) must be in range, only for a job that is published as nda. Penalty and
// extra terms of any other job are cleared before storing (tidy), so a stray
// penalty is not an error.
func (c *checker) nda(in JobInput) {
	vis := in.Visibility
	if vis == "" {
		vis = visPublic
	}
	c.enum("visibility", vis, visibilities)
	c.shown("summary", in.Summary, maxSummary)
	c.shown("nda_extra_terms", in.NDAExtraTerms, maxNDAExtraTerms)
	if vis != visNDA {
		return
	}
	if c.publish && strings.TrimSpace(in.Summary) == "" {
		c.fail("summary", "required")
	}
	switch in.NDAMode {
	case "", ndaModeTemplate:
		c.amount("nda_penalty_vnd", in.NDAPenaltyVND, minPenaltyVND, maxPenaltyVND)
		if in.NDAMode == ndaModeTemplate {
			c.articles(in.NDATemplate, in.NDAArticles)
		}
	case ndaModeFile:
		// the penalty is whatever the client's PDF says (ADR-014 D3); tidy clears the field
		if c.publish && in.NDAFileID == nil {
			c.fail("nda_file_id", "required")
		}
	default:
		c.fail("nda_mode", "must be one of: template, file")
	}
}

// articles checks a template-mode NDA: a known template, at most 20 articles of
// bounded text without invisible characters, locked articles exactly as the template
// has them, and, to publish, every locked article present once and nothing empty.
func (c *checker) articles(code string, arts []entity.NDAArticle) {
	t, ok := ndaTemplateByCode(code)
	if !ok {
		c.fail("nda_template", "unknown template")
		return
	}
	if len(arts) > maxNDAArticles {
		c.fail("nda_articles", fmt.Sprintf("at most %d articles", maxNDAArticles))
	}
	seen := map[entity.NDAArticle]int{}
	for i, a := range arts {
		f := fmt.Sprintf("nda_articles[%d]", i)
		c.shown(f+".title", a.Title, maxArticleTitle)
		c.shown(f+".body", a.Body, maxArticleBody)
		if c.publish && (strings.TrimSpace(a.Title) == "" || strings.TrimSpace(a.Body) == "") {
			c.fail(f, "title and body are required")
		}
		if a.Locked {
			if !slices.Contains(t.Articles, a) {
				c.fail(f, "a locked article cannot be edited")
			}
			seen[a]++
		}
	}
	if !c.publish {
		return
	}
	for _, a := range t.Articles {
		if a.Locked && seen[a] != 1 {
			c.fail("nda_articles", "the template's locked articles must stay, once each")
			return
		}
	}
}

func (c *checker) deadline(v string, now time.Time) {
	if v == "" {
		if c.publish {
			c.fail("deadline", "required")
		}
		return
	}
	d, err := time.ParseInLocation(time.DateOnly, v, vnLoc)
	if err != nil || d.Year() < 1 { // Postgres DATE has no year 0
		c.fail("deadline", "must be a date as YYYY-MM-DD")
		return
	}
	if !c.publish {
		return
	}
	y, m, day := now.In(vnLoc).Date()
	today := time.Date(y, m, day, 0, 0, 0, 0, vnLoc)
	if !d.After(today) || d.After(today.AddDate(0, 0, maxDays)) {
		c.fail("deadline", fmt.Sprintf("must be after today and within %d days", maxDays))
	}
}
