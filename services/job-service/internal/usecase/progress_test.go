package usecase

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// vnTime is a wall-clock time in Vietnam.
func vnTime(y int, m time.Month, d, h, min int) time.Time {
	return time.Date(y, m, d, h, min, 0, 0, vnLoc)
}

func wantField(t *testing.T, err error, field, name string) {
	t.Helper()
	var ve *ValidationError
	switch {
	case field == "" && err != nil:
		t.Errorf("%s: %v, want ok", name, err)
	case field != "" && (!errors.As(err, &ve) || ve.Fields[field] == ""):
		t.Errorf("%s: %v, want a %s field error", name, err, field)
	}
}

func TestValidateStartPlan_Range(t *testing.T) {
	now := vnTime(2026, 10, 22, 23, 30)
	ms := []entity.Milestone{{Seq: 2, DueDate: "2026-11-30"}, {Seq: 1, DueDate: "2026-10-30"}}
	for _, tc := range []struct {
		name, date, note, field string
	}{
		{"today", "2026-10-22", "", ""},
		{"first due date", "2026-10-30", "Bắt đầu từ phác thảo", ""},
		{"after the first milestone", "2026-10-31", "", "start_date"},
		{"yesterday", "2026-10-21", "", "start_date"},
		{"not a date", "22/10/2026", "", "start_date"},
		{"empty", "", "", "start_date"},
		{"long note", "2026-10-23", strings.Repeat("a", 501), "note"},
		{"invisible characters", "2026-10-23", "bắt " + string(rune(0x202e)) + "đầu", "note"},
	} {
		wantField(t, validateStartPlan(tc.date, tc.note, ms, now), tc.field, tc.name)
	}
	// the first milestone is overdue already: only today is left
	late := []entity.Milestone{{Seq: 1, DueDate: "2026-10-20"}}
	wantField(t, validateStartPlan("2026-10-22", "", late, now), "", "today with an overdue first milestone")
	wantField(t, validateStartPlan("2026-10-23", "", late, now), "start_date", "tomorrow with an overdue first milestone")
	// just after midnight in Vietnam it is already the 23rd, though still the 22nd in UTC
	wantField(t, validateStartPlan("2026-10-22", "", ms, vnTime(2026, 10, 23, 0, 30)), "start_date", "yesterday in Vietnam")
}

func TestStartRange_FirstMilestoneOrToday(t *testing.T) {
	now := vnTime(2026, 10, 22, 9, 0)
	if lo, hi := startRange([]entity.Milestone{{Seq: 1, DueDate: "2026-10-30"}}, now); lo != "2026-10-22" || hi != "2026-10-30" {
		t.Fatalf("range = %s..%s", lo, hi)
	}
	if lo, hi := startRange([]entity.Milestone{{Seq: 1, DueDate: "2026-10-01"}}, now); lo != "2026-10-22" || hi != "2026-10-22" {
		t.Fatalf("range with an overdue first milestone = %s..%s", lo, hi)
	}
	if lo, hi := startRange(nil, now); lo != "2026-10-22" || hi != "2026-10-22" {
		t.Fatalf("range without milestones = %s..%s", lo, hi)
	}
}

func TestValidateProgress_Fields(t *testing.T) {
	now := vnTime(2026, 10, 22, 9, 0)
	d := func(s string) *string { return &s }
	for _, tc := range []struct {
		name     string
		note     string
		expected *string
		field    string
	}{
		{"note only", "Đúng tiến độ.", nil, ""},
		{"with a date", "Chậm 1–2 ngày.", d("2026-10-24"), ""},
		{"today", "Xong hôm nay.", d("2026-10-22"), ""},
		{"empty note", "  ", nil, "note"},
		{"long note", strings.Repeat("a", 501), nil, "note"},
		{"past date", "Chậm.", d("2026-10-21"), "expected_date"},
		{"far date", "Chậm.", d("2027-10-23"), "expected_date"},
		{"bad date", "Chậm.", d("tomorrow"), "expected_date"},
	} {
		wantField(t, validateProgress(tc.note, tc.expected, nil, now), tc.field, tc.name)
	}
}
