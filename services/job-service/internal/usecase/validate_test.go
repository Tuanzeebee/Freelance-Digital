package usecase

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

var testNow = time.Date(2026, 10, 13, 5, 0, 0, 0, time.UTC) // 12:00 on 13/10 in Vietnam

func validJob() JobInput {
	return JobInput{
		Title:        "Thiết kế logo cho cửa hàng",
		Category:     "design",
		ProjectType:  "one_time",
		Level:        "intermediate",
		Skills:       []string{"Figma", "Illustrator"},
		Description:  strings.Repeat("a", 60),
		Deliverables: []string{"File logo vector"},
		BudgetType:   "range",
		BudgetMinVND: 1_000_000,
		BudgetMaxVND: 3_000_000,
		DurationDays: 14,
		Deadline:     "2026-11-01",
		FigmaURL:     "https://www.figma.com/design/AbCdEfGhIjKlMn/Logo",
	}
}

func items(n int, v string) []string {
	s := make([]string, n)
	for i := range s {
		s[i] = v
	}
	return s
}

func fieldsOf(t *testing.T, err error) map[string]string {
	t.Helper()
	if err == nil {
		t.Fatal("want ValidationError, got nil")
	}
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("errors.Is(err, ErrValidation) = false for %v", err)
	}
	var ve *ValidationError
	if !errors.As(err, &ve) {
		t.Fatalf("errors.As *ValidationError failed for %T", err)
	}
	return ve.Fields
}

func TestValidatePublish_ValidInput_OK(t *testing.T) {
	if err := ValidatePublish(validJob(), testNow); err != nil {
		t.Fatalf("valid job rejected: %v", err)
	}
	hi := validJob()
	hi.BudgetType, hi.BudgetMinVND, hi.BudgetMaxVND = "fixed", 2_000_000_000, 2_000_000_000
	hi.FigmaURL, hi.TargetAudience = "", strings.Repeat("a", 300)
	hi.Title, hi.Description, hi.DurationDays = strings.Repeat("a", 120), strings.Repeat("a", 5000), 365
	hi.Skills, hi.Deliverables = items(15, strings.Repeat("s", 50)), items(10, strings.Repeat("d", 200))
	if err := ValidatePublish(hi, testNow); err != nil {
		t.Fatalf("upper boundary job rejected: %v", err)
	}
	lo := validJob()
	lo.Title, lo.Description, lo.DurationDays = strings.Repeat("a", 10), strings.Repeat("a", 50), 1
	lo.BudgetMinVND, lo.BudgetMaxVND = 100_000, 100_000
	if err := ValidatePublish(lo, testNow); err != nil {
		t.Fatalf("lower boundary job rejected: %v", err)
	}
}

func TestValidatePublish_EachRule_FieldError(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*JobInput)
		field  string
	}{
		{"title 9 chars", func(j *JobInput) { j.Title = "123456789" }, "title"},
		{"title blank", func(j *JobInput) { j.Title = "          " }, "title"},
		{"title 121 chars", func(j *JobInput) { j.Title = strings.Repeat("a", 121) }, "title"},
		{"title trimmed to 9", func(j *JobInput) { j.Title = "  123456789  " }, "title"},
		{"category unknown", func(j *JobInput) { j.Category = "art" }, "category"},
		{"category empty", func(j *JobInput) { j.Category = "" }, "category"},
		{"project_type unknown", func(j *JobInput) { j.ProjectType = "weekly" }, "project_type"},
		{"project_type empty", func(j *JobInput) { j.ProjectType = "" }, "project_type"},
		{"level unknown", func(j *JobInput) { j.Level = "guru" }, "level"},
		{"level empty", func(j *JobInput) { j.Level = "" }, "level"},
		{"skills nil", func(j *JobInput) { j.Skills = nil }, "skills"},
		{"skills 16 items", func(j *JobInput) { j.Skills = items(16, "go") }, "skills"},
		{"skill 51 chars", func(j *JobInput) { j.Skills = []string{strings.Repeat("a", 51)} }, "skills"},
		{"skill blank item", func(j *JobInput) { j.Skills = []string{"go", "  "} }, "skills"},
		{"description 49 chars", func(j *JobInput) { j.Description = strings.Repeat("a", 49) }, "description"},
		{"description 5001 chars", func(j *JobInput) { j.Description = strings.Repeat("a", 5001) }, "description"},
		{"deliverables nil", func(j *JobInput) { j.Deliverables = nil }, "deliverables"},
		{"deliverables 11 items", func(j *JobInput) { j.Deliverables = items(11, "x") }, "deliverables"},
		{"deliverable 201 chars", func(j *JobInput) { j.Deliverables = []string{strings.Repeat("a", 201)} }, "deliverables"},
		{"deliverable blank item", func(j *JobInput) { j.Deliverables = []string{""} }, "deliverables"},
		{"target_audience 301 chars", func(j *JobInput) { j.TargetAudience = strings.Repeat("a", 301) }, "target_audience"},
		{"figma wrong host", func(j *JobInput) { j.FigmaURL = "https://figma.com.evil.io/design/AbCdEfGhIjKlMn" }, "figma_url"},
		{"figma http", func(j *JobInput) { j.FigmaURL = "http://www.figma.com/design/AbCdEfGhIjKlMn" }, "figma_url"},
		{"budget_type unknown", func(j *JobInput) { j.BudgetType = "hourly" }, "budget_type"},
		{"budget_type empty", func(j *JobInput) { j.BudgetType = "" }, "budget_type"},
		{"budget min > max", func(j *JobInput) { j.BudgetMinVND, j.BudgetMaxVND = 3_000_000, 1_000_000 }, "budget_max_vnd"},
		{"fixed with min != max", func(j *JobInput) { j.BudgetType = "fixed" }, "budget_max_vnd"},
		{"budget min 99_999", func(j *JobInput) { j.BudgetMinVND = 99_999 }, "budget_min_vnd"},
		{"budget min zero", func(j *JobInput) { j.BudgetMinVND = 0 }, "budget_min_vnd"},
		{"budget max over cap", func(j *JobInput) { j.BudgetMaxVND = 2_000_000_001 }, "budget_max_vnd"},
		{"budget max zero", func(j *JobInput) { j.BudgetMaxVND = 0 }, "budget_max_vnd"},
		{"duration 0", func(j *JobInput) { j.DurationDays = 0 }, "duration_days"},
		{"duration 366", func(j *JobInput) { j.DurationDays = 366 }, "duration_days"},
		{"duration negative", func(j *JobInput) { j.DurationDays = -3 }, "duration_days"},
		{"deadline empty", func(j *JobInput) { j.Deadline = "" }, "deadline"},
		{"deadline wrong format", func(j *JobInput) { j.Deadline = "01/11/2026" }, "deadline"},
		{"deadline impossible date", func(j *JobInput) { j.Deadline = "2026-02-30" }, "deadline"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := validJob()
			c.mutate(&in)
			if f := fieldsOf(t, ValidatePublish(in, testNow)); f[c.field] == "" {
				t.Fatalf("want error on %q, got fields %v", c.field, f)
			}
		})
	}
}

func TestValidatePublish_MultipleBadFields_AllReported(t *testing.T) {
	in := validJob()
	in.Title, in.Level, in.DurationDays = "short", "", 0
	err := ValidatePublish(in, testNow)
	f := fieldsOf(t, err)
	if len(f) != 3 || f["title"] == "" || f["level"] == "" || f["duration_days"] == "" {
		t.Fatalf("want exactly title, level, duration_days; got %v", f)
	}
	if msg := err.Error(); !strings.Contains(msg, "title") || !strings.Contains(msg, "duration_days") {
		t.Errorf("Error() should list fields, got %q", msg)
	}
}

func TestValidatePublish_LengthsCountRunesNotBytes(t *testing.T) {
	in := validJob()
	in.Title = strings.Repeat("Đ", 10)            // 20 bytes, 10 runes
	in.Skills = []string{strings.Repeat("ế", 50)} // 150 bytes, 50 runes
	if err := ValidatePublish(in, testNow); err != nil {
		t.Fatalf("rune-counted input rejected: %v", err)
	}
	in.Title = strings.Repeat("Đ", 121) // 242 bytes
	if f := fieldsOf(t, ValidatePublish(in, testNow)); f["title"] == "" {
		t.Fatalf("121-rune title accepted: %v", f)
	}
}

func TestValidatePublish_DeadlineTodayVN_Rejected(t *testing.T) {
	vnLate := time.Date(2026, 10, 13, 17, 30, 0, 0, time.UTC) // 14/10 00:30 in Vietnam
	cases := []struct {
		now      time.Time
		deadline string
		ok       bool
	}{
		{vnLate, "2026-10-13", false}, // yesterday in Vietnam
		{vnLate, "2026-10-14", false}, // "today" in Vietnam, still the 13th in UTC
		{vnLate, "2026-10-15", true},
		{vnLate, "2027-10-14", true},  // today + 365 days
		{vnLate, "2027-10-15", false}, // today + 366 days
		{testNow, "2026-10-13", false},
		{testNow, "2026-10-14", true},
		{time.Date(2026, 10, 13, 16, 59, 0, 0, time.UTC), "2026-10-14", true}, // 23:59 on the 13th in Vietnam
	}
	for _, c := range cases {
		in := validJob()
		in.Deadline = c.deadline
		err := ValidatePublish(in, c.now)
		if c.ok && err != nil {
			t.Errorf("now=%s deadline=%s: unexpected error %v", c.now.Format(time.RFC3339), c.deadline, err)
		}
		if !c.ok {
			if f := fieldsOf(t, err); f["deadline"] == "" {
				t.Errorf("now=%s deadline=%s: want deadline error, got %v", c.now.Format(time.RFC3339), c.deadline, f)
			}
		}
	}
}

func TestValidateDraft_EmptyDraft_OK(t *testing.T) {
	if err := ValidateDraft(JobInput{}); err != nil {
		t.Fatalf("zero draft: %v", err)
	}
	if err := ValidateDraft(JobInput{Title: "x"}); err != nil {
		t.Fatalf("title-only draft: %v", err)
	}
	if err := ValidateDraft(validJob()); err != nil {
		t.Fatalf("complete draft: %v", err)
	}
	in := validJob()
	in.Skills = []string{""} // blank items are only a publish problem
	if err := ValidateDraft(in); err != nil {
		t.Fatalf("draft with blank skill: %v", err)
	}
	low := JobInput{Title: "x", Description: "short", BudgetMinVND: 5, BudgetMaxVND: 10, BudgetType: "fixed", DurationDays: 1, Deadline: "2020-01-01"}
	if err := ValidateDraft(low); err != nil {
		t.Fatalf("lower bounds must not apply to drafts: %v", err)
	}
}

func TestValidateDraft_UpperBoundsAndEnums_FieldError(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*JobInput)
		field  string
	}{
		{"category unknown", func(j *JobInput) { j.Category = "art" }, "category"},
		{"project_type unknown", func(j *JobInput) { j.ProjectType = "x" }, "project_type"},
		{"level unknown", func(j *JobInput) { j.Level = "x" }, "level"},
		{"budget_type unknown", func(j *JobInput) { j.BudgetType = "x" }, "budget_type"},
		{"title 121", func(j *JobInput) { j.Title = strings.Repeat("a", 121) }, "title"},
		{"description 5001", func(j *JobInput) { j.Description = strings.Repeat("a", 5001) }, "description"},
		{"target_audience 301", func(j *JobInput) { j.TargetAudience = strings.Repeat("a", 301) }, "target_audience"},
		{"skills 16", func(j *JobInput) { j.Skills = items(16, "go") }, "skills"},
		{"skill 51 chars", func(j *JobInput) { j.Skills = []string{strings.Repeat("a", 51)} }, "skills"},
		{"deliverables 11", func(j *JobInput) { j.Deliverables = items(11, "x") }, "deliverables"},
		{"deliverable 201 chars", func(j *JobInput) { j.Deliverables = []string{strings.Repeat("a", 201)} }, "deliverables"},
		{"figma invalid", func(j *JobInput) { j.FigmaURL = "http://figma.com/design/AbCdEfGhIjKlMn" }, "figma_url"},
		{"budget min over cap", func(j *JobInput) { j.BudgetMinVND = 2_000_000_001 }, "budget_min_vnd"},
		{"budget max over cap", func(j *JobInput) { j.BudgetMaxVND = 2_000_000_001 }, "budget_max_vnd"},
		{"budget negative", func(j *JobInput) { j.BudgetMinVND = -1 }, "budget_min_vnd"},
		{"budget min > max (db check)", func(j *JobInput) { j.BudgetMinVND, j.BudgetMaxVND = 5, 3 }, "budget_max_vnd"},
		{"duration 366", func(j *JobInput) { j.DurationDays = 366 }, "duration_days"},
		{"duration negative", func(j *JobInput) { j.DurationDays = -1 }, "duration_days"},
		{"effort 366", func(j *JobInput) { j.EffortDays = 366 }, "effort_days"},
		{"effort negative", func(j *JobInput) { j.EffortDays = -1 }, "effort_days"},
		{"deadline not a date", func(j *JobInput) { j.Deadline = "tomorrow" }, "deadline"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var in JobInput
			c.mutate(&in)
			if f := fieldsOf(t, ValidateDraft(in)); f[c.field] == "" {
				t.Fatalf("want error on %q, got %v", c.field, f)
			}
		})
	}
}

func TestValidate_ControlChars_FieldError(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*JobInput)
		field  string
	}{
		{"title NUL", func(j *JobInput) { j.Title = "Thiết kế logo\x00 mới" }, "title"},
		{"description NUL", func(j *JobInput) { j.Description = strings.Repeat("a", 59) + "\x00" }, "description"},
		{"description ESC", func(j *JobInput) { j.Description = strings.Repeat("a", 59) + "\x1b" }, "description"},
		{"description DEL", func(j *JobInput) { j.Description = strings.Repeat("a", 59) + "\x7f" }, "description"},
		{"target_audience BEL", func(j *JobInput) { j.TargetAudience = "freelancers\a" }, "target_audience"},
		{"skill NUL", func(j *JobInput) { j.Skills = []string{"go", "ru\x00st"} }, "skills"},
		{"deliverable NUL", func(j *JobInput) { j.Deliverables = []string{"logo\x00"} }, "deliverables"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := validJob()
			c.mutate(&in)
			if f := fieldsOf(t, ValidatePublish(in, testNow)); f[c.field] == "" {
				t.Fatalf("publish: want error on %q, got %v", c.field, f)
			}
			if f := fieldsOf(t, ValidateDraft(in)); f[c.field] == "" {
				t.Fatalf("draft: want error on %q, got %v", c.field, f)
			}
		})
	}
}

func TestValidate_NewlinesAndTabs_OK(t *testing.T) {
	in := validJob()
	in.Description = "Dòng một\r\nDòng hai\n\tthụt lề " + strings.Repeat("a", 40)
	in.Deliverables = []string{"cột A\tcột B"}
	if err := ValidatePublish(in, testNow); err != nil {
		t.Fatalf("publish rejected newline/tab: %v", err)
	}
	if err := ValidateDraft(in); err != nil {
		t.Fatalf("draft rejected newline/tab: %v", err)
	}
}

func TestValidateDraft_DeadlineYearZero_Rejected(t *testing.T) {
	if f := fieldsOf(t, ValidateDraft(JobInput{Deadline: "0000-01-01"})); f["deadline"] == "" {
		t.Fatalf("draft: want deadline error, got %v", f)
	}
	if f := fieldsOf(t, ValidatePublish(JobInput{Deadline: "0000-01-01"}, testNow)); f["deadline"] == "" {
		t.Fatalf("publish: want deadline error, got %v", f)
	}
}

func TestErrors_SentinelMatching(t *testing.T) {
	id := uuid.New()
	var err error = &PendingError{IDs: []uuid.UUID{id}}
	if !errors.Is(err, ErrAttachmentsPending) {
		t.Error("PendingError must match ErrAttachmentsPending")
	}
	if errors.Is(err, ErrValidation) {
		t.Error("PendingError must not match ErrValidation")
	}
	var pe *PendingError
	if !errors.As(err, &pe) || len(pe.IDs) != 1 || pe.IDs[0] != id {
		t.Errorf("errors.As PendingError failed: %v", pe)
	}
	if !strings.Contains(err.Error(), "1") {
		t.Errorf("PendingError.Error() should mention the count: %q", err.Error())
	}
	var ve error = &ValidationError{Fields: map[string]string{"b": "bad", "a": "worse"}}
	if errors.Is(ve, ErrAttachmentsPending) {
		t.Error("ValidationError must not match ErrAttachmentsPending")
	}
	if got, want := ve.Error(), "validation failed: a: worse; b: bad"; got != want {
		t.Errorf("Error() = %q, want %q (sorted by field)", got, want)
	}
}

func ndaJob() JobInput {
	in := validJob()
	in.Visibility, in.Summary = "nda", "Thiết kế lại trang bán hàng cho một thương hiệu cà phê"
	in.NDAPenaltyVND, in.NDAExtraTerms = 5_000_000, "Không đăng ảnh thiết kế lên portfolio."
	return in
}

func TestValidatePublish_NDARules(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*JobInput)
		field  string // "" = valid
		msg    string // substring of the field message
	}{
		{"valid nda", func(j *JobInput) {}, "", ""},
		{"summary empty", func(j *JobInput) { j.Summary = "" }, "summary", "required"},
		{"summary blank", func(j *JobInput) { j.Summary = "  \n " }, "summary", "required"},
		{"summary 300 chars", func(j *JobInput) { j.Summary = strings.Repeat("ạ", 300) }, "", ""},
		{"summary 301 chars", func(j *JobInput) { j.Summary = strings.Repeat("a", 301) }, "summary", "at most 300 characters"},
		{"summary control char", func(j *JobInput) { j.Summary = "ok\x00" }, "summary", "contains control or invisible formatting characters"},
		{"summary right-to-left override", func(j *JobInput) { j.Summary = "ok\u202e" }, "summary", "contains control or invisible formatting characters"},
		{"penalty zero", func(j *JobInput) { j.NDAPenaltyVND = 0 }, "nda_penalty_vnd", "must be between 100000 and 2000000000"},
		{"penalty 99_999", func(j *JobInput) { j.NDAPenaltyVND = 99_999 }, "nda_penalty_vnd", "must be between 100000 and 2000000000"},
		{"penalty 100_000", func(j *JobInput) { j.NDAPenaltyVND = 100_000 }, "", ""},
		{"penalty 2_000_000_000", func(j *JobInput) { j.NDAPenaltyVND = 2_000_000_000 }, "", ""},
		{"penalty 2_000_000_001", func(j *JobInput) { j.NDAPenaltyVND = 2_000_000_001 }, "nda_penalty_vnd", "must be between 100000 and 2000000000"},
		{"extra terms empty", func(j *JobInput) { j.NDAExtraTerms = "" }, "", ""},
		{"extra terms 2000 chars", func(j *JobInput) { j.NDAExtraTerms = strings.Repeat("a", 2000) }, "", ""},
		{"extra terms 2001 chars", func(j *JobInput) { j.NDAExtraTerms = strings.Repeat("a", 2001) }, "nda_extra_terms", "at most 2000 characters"},
		{"extra terms control char", func(j *JobInput) { j.NDAExtraTerms = "a\x07" }, "nda_extra_terms", "contains control or invisible formatting characters"},
		{"extra terms right-to-left override", func(j *JobInput) { j.NDAExtraTerms = "Không đăng \u202eảnh" }, "nda_extra_terms", "contains control or invisible formatting characters"},
		{"extra terms zero-width space", func(j *JobInput) { j.NDAExtraTerms = "a\u200bb" }, "nda_extra_terms", "contains control or invisible formatting characters"},
		{"extra terms byte order mark", func(j *JobInput) { j.NDAExtraTerms = "\ufeffa" }, "nda_extra_terms", "contains control or invisible formatting characters"},
		{"extra terms newline and tab stay", func(j *JobInput) { j.NDAExtraTerms = "a\n\tb\r\nc" }, "", ""},
		{"public, invisible character in extra terms still refused", func(j *JobInput) { *j = validJob(); j.NDAExtraTerms = "a\u202eb" }, "nda_extra_terms", "contains control or invisible formatting characters"},
		{"visibility unknown", func(j *JobInput) { j.Visibility = "secret" }, "visibility", "must be one of: public, anonymous, nda"},
		{"public, NDA fields empty", func(j *JobInput) { *j = validJob() }, "", ""},
		{"public, empty visibility", func(j *JobInput) { *j = validJob(); j.Visibility = "" }, "", ""},
		{"public, stray penalty ignored", func(j *JobInput) { *j = validJob(); j.NDAPenaltyVND = 5 }, "", ""},
		{"anonymous needs no summary or penalty", func(j *JobInput) { *j = validJob(); j.Visibility = "anonymous" }, "", ""},
		{"public, long summary still capped", func(j *JobInput) { *j = validJob(); j.Summary = strings.Repeat("a", 301) }, "summary", "at most 300 characters"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := ndaJob()
			c.mutate(&in)
			err := ValidatePublish(in, testNow)
			if c.field == "" {
				if err != nil {
					t.Fatalf("want valid, got %v", err)
				}
				return
			}
			if got := fieldsOf(t, err)[c.field]; !strings.Contains(got, c.msg) {
				t.Fatalf("fields[%q] = %q, want it to contain %q", c.field, got, c.msg)
			}
		})
	}
}

func TestValidateDraft_NDAFields_InvisibleFormatCharacter_Refused(t *testing.T) {
	for _, field := range []string{"summary", "nda_extra_terms"} {
		in := JobInput{Visibility: "nda", Summary: "ok", NDAExtraTerms: "ok"}
		if field == "summary" {
			in.Summary = "a\u202eb"
		} else {
			in.NDAExtraTerms = "a\u202eb"
		}
		if got := fieldsOf(t, ValidateDraft(in))[field]; !strings.Contains(got, "invisible formatting") {
			t.Errorf("draft %s with U+202E: fields = %q, want the invisible-character message", field, got)
		}
	}
}

func TestValidateDraft_NDAFields_OnlyUpperBounds(t *testing.T) {
	in := JobInput{Visibility: "nda"} // a fresh nda draft has no summary or penalty yet
	if err := ValidateDraft(in); err != nil {
		t.Fatalf("empty nda draft rejected: %v", err)
	}
	in.NDAPenaltyVND = 50_000 // below the publish minimum, still a draft
	if err := ValidateDraft(in); err != nil {
		t.Fatalf("small penalty in a draft rejected: %v", err)
	}
	in.NDAPenaltyVND = 2_000_000_001
	if f := fieldsOf(t, ValidateDraft(in)); f["nda_penalty_vnd"] == "" {
		t.Fatalf("want nda_penalty_vnd error, got %v", f)
	}
}
