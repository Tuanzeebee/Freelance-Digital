package usecase

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

func TestSuggestedTemplate_EachCategory(t *testing.T) {
	for cat, want := range map[string]string{"programming": "code", "blockchain": "code", "design": "uiux",
		"writing": "assets", "marketing": "assets", "music": "assets"} {
		if got := SuggestedTemplate(cat); got != want {
			t.Errorf("%s: want %s, got %s", cat, want, got)
		}
	}
	if got := SuggestedTemplate(""); got != "code" {
		t.Errorf("unknown category: want the code template, got %s", got)
	}
}

func TestBoardTemplates_VNAndEN_LastIsDone(t *testing.T) {
	for _, lang := range []string{"VN", "EN"} {
		for _, tpl := range boardTemplateNames {
			cols := boardTemplates[lang][tpl]
			if len(cols) != 4 {
				t.Fatalf("%s/%s: want 4 columns, got %v", lang, tpl, cols)
			}
			for _, c := range cols {
				if err := validateColumnName(c); err != nil {
					t.Errorf("%s/%s %q: %v", lang, tpl, c, err)
				}
			}
		}
	}
	if got := boardTemplates["VN"]["code"][3]; got != "Xong" {
		t.Errorf("VN code last column: %q", got)
	}
	if got := boardTemplates["EN"]["uiux"][0]; got != "Ideas" {
		t.Errorf("EN uiux first column: %q", got)
	}
}

// board3 is the plan's example: A in Done (2 unticked items), B elsewhere (3 items, 1 ticked), C
// elsewhere with no checklist. 3 of 6 units are done.
func board3(t *testing.T) ([]entity.BoardColumn, []entity.BoardCard, []entity.ChecklistItem) {
	t.Helper()
	todo, done := entity.BoardColumn{ID: uuid.New(), Name: "To do", Position: 0}, entity.BoardColumn{ID: uuid.New(), Name: "Done", Position: 1, IsDone: true}
	a := entity.BoardCard{ID: uuid.New(), ColumnID: done.ID, Title: "A"}
	b := entity.BoardCard{ID: uuid.New(), ColumnID: todo.ID, Title: "B"}
	c := entity.BoardCard{ID: uuid.New(), ColumnID: todo.ID, Title: "C"}
	items := []entity.ChecklistItem{{CardID: a.ID}, {CardID: a.ID}, {CardID: b.ID, Done: true}, {CardID: b.ID}, {CardID: b.ID}}
	return []entity.BoardColumn{todo, done}, []entity.BoardCard{a, b, c}, items
}

func TestSummarizeBoard_Units(t *testing.T) {
	cols, cards, items := board3(t)
	s := SummarizeBoard(cols, cards, items, contractNow)
	if s.UnitsDone != 3 || s.UnitsTotal != 6 || s.Percent != 50 {
		t.Fatalf("want 3/6 = 50%%, got %d/%d = %d%%", s.UnitsDone, s.UnitsTotal, s.Percent)
	}
	if s.CardsPerColumn[cols[0].ID] != 2 || s.CardsPerColumn[cols[1].ID] != 1 {
		t.Fatalf("cards per column: %v", s.CardsPerColumn)
	}
}

func TestSummarizeBoard_RoundsDown(t *testing.T) {
	cols, cards, items := board3(t)
	cards, items = cards[:1], nil // A alone, in Done, no checklist: 1/1
	cards = append(cards, entity.BoardCard{ID: uuid.New(), ColumnID: cols[0].ID}, entity.BoardCard{ID: uuid.New(), ColumnID: cols[0].ID})
	if s := SummarizeBoard(cols, cards, items, contractNow); s.Percent != 33 {
		t.Fatalf("1/3 rounds down to 33, got %d", s.Percent)
	}
}

func TestSummarizeBoard_ArchivedNotCounted_EmptyIsZero(t *testing.T) {
	cols, cards, items := board3(t)
	at := contractNow
	for i := range cards {
		cards[i].ArchivedAt = &at
	}
	s := SummarizeBoard(cols, cards, items, contractNow)
	if s.Percent != 0 || s.UnitsTotal != 0 || len(s.Overdue) != 0 || s.CardsPerColumn[cols[0].ID] != 0 {
		t.Fatalf("all archived: %+v", s)
	}
	if s := SummarizeBoard(cols, nil, nil, contractNow); s.Percent != 0 || s.UnitsTotal != 0 {
		t.Fatalf("no cards: %+v", s)
	}
}

func TestSummarizeBoard_Overdue_VNToday(t *testing.T) {
	cols, cards, items := board3(t)
	yesterday, today := "2026-10-20", "2026-10-21" // contractNow is 23:30 on the 21st in Vietnam
	cards[0].DueDate = &yesterday                  // A is in Done: never overdue
	cards[1].DueDate = &yesterday                  // B: overdue
	cards[2].DueDate = &today                      // C: due today is not overdue
	s := SummarizeBoard(cols, cards, items, contractNow)
	if len(s.Overdue) != 1 || s.Overdue[0].CardID != cards[1].ID || s.Overdue[0].DueDate != yesterday {
		t.Fatalf("want only B overdue, got %+v", s.Overdue)
	}
	// 17:30 UTC on the 21st is already the 22nd in Vietnam: C is overdue then
	late := time.Date(2026, 10, 21, 17, 30, 0, 0, time.UTC)
	if s := SummarizeBoard(cols, cards, items, late); len(s.Overdue) != 2 {
		t.Fatalf("on the 22nd in Vietnam B and C are overdue, got %+v", s.Overdue)
	}
}

func goodCard() CardInput {
	due, seq := "2026-10-30", 2
	return CardInput{Title: "Làm trang chủ", Description: "Mô tả\nnhiều dòng", DueDate: &due, Labels: []string{"red", "blue"},
		MilestoneSeq: &seq, Checklist: []ChecklistInput{{Text: "Bố cục"}, {Text: "Màu sắc", Done: true}}}
}

func TestValidateCard_Limits(t *testing.T) {
	if err := validateCard(goodCard(), contractNow, 2); err != nil {
		t.Fatalf("good card: %v", err)
	}
	past, far, bad := "2020-01-01", "2028-10-21", "30/10/2026"
	edge := "2028-10-20" // contractNow is 21/10/2026 in Vietnam; +730 days (2028 is a leap year) is 20/10/2028
	cases := []struct {
		name  string
		edit  func(*CardInput)
		field string // "" = valid
	}{
		{"title 120 characters", func(c *CardInput) { c.Title = strings.Repeat("a", 120) }, ""},
		{"title 121 characters", func(c *CardInput) { c.Title = strings.Repeat("a", 121) }, "title"},
		{"empty title", func(c *CardInput) { c.Title = "  " }, "title"},
		{"zero-width space in title", func(c *CardInput) { c.Title = "a" + string(rune(0x200b)) + "b" }, "title"},
		{"description 4000", func(c *CardInput) { c.Description = strings.Repeat("a", 4000) }, ""},
		{"description 4001", func(c *CardInput) { c.Description = strings.Repeat("a", 4001) }, "description"},
		{"right-to-left override in description", func(c *CardInput) { c.Description = "a" + string(rune(0x202e)) + "b" }, "description"},
		{"NUL in description", func(c *CardInput) { c.Description = "a\x00b" }, "description"},
		{"30 checklist items", func(c *CardInput) { c.Checklist = make([]ChecklistInput, 30); fill(c.Checklist) }, ""},
		{"31 checklist items", func(c *CardInput) { c.Checklist = make([]ChecklistInput, 31); fill(c.Checklist) }, "checklist"},
		{"checklist item 201 characters", func(c *CardInput) { c.Checklist[1].Text = strings.Repeat("a", 201) }, "checklist.1.text"},
		{"empty checklist item", func(c *CardInput) { c.Checklist[0].Text = " " }, "checklist.0.text"},
		{"zero-width space in checklist item", func(c *CardInput) { c.Checklist[1].Text = "a" + string(rune(0x200b)) }, "checklist.1.text"},
		{"due long past is kept", func(c *CardInput) { c.DueDate = &past }, ""},
		{"due on the last day", func(c *CardInput) { c.DueDate = &edge }, ""},
		{"due one day too far", func(c *CardInput) { c.DueDate = &far }, "due_date"},
		{"due not a date", func(c *CardInput) { c.DueDate = &bad }, "due_date"},
		{"no due date", func(c *CardInput) { c.DueDate = nil }, ""},
		{"six labels", func(c *CardInput) { c.Labels = []string{"red", "orange", "yellow", "green", "blue", "purple"} }, ""},
		{"duplicate label", func(c *CardInput) { c.Labels = []string{"red", "red"} }, "labels"},
	}
	for _, tc := range cases {
		in := goodCard()
		tc.edit(&in)
		err := validateCard(in, contractNow, 2)
		if tc.field == "" {
			if err != nil {
				t.Errorf("%s: want valid, got %v", tc.name, err)
			}
			continue
		}
		var ve *ValidationError
		if !errors.As(err, &ve) || ve.Fields[tc.field] == "" {
			t.Errorf("%s: want a %q error, got %v", tc.name, tc.field, err)
		}
	}
}

func fill(items []ChecklistInput) {
	for i := range items {
		items[i].Text = "item"
	}
}

func TestValidateCard_BadMilestoneOrLabel_FieldErrors(t *testing.T) {
	nine, zero := 9, 0
	for name, tc := range map[string]struct {
		edit  func(*CardInput)
		field string
	}{
		"milestone 9 of 2": {func(c *CardInput) { c.MilestoneSeq = &nine }, "milestone_seq"},
		"milestone 0":      {func(c *CardInput) { c.MilestoneSeq = &zero }, "milestone_seq"},
		"label pink":       {func(c *CardInput) { c.Labels = []string{"pink"} }, "labels"},
	} {
		in := goodCard()
		tc.edit(&in)
		var ve *ValidationError
		if err := validateCard(in, contractNow, 2); !errors.As(err, &ve) || ve.Fields[tc.field] == "" {
			t.Errorf("%s: want a %q error, got %v", name, tc.field, err)
		}
	}
	// a card with a milestone on a contract that has none
	in := goodCard()
	var ve *ValidationError
	if err := validateCard(in, contractNow, 0); !errors.As(err, &ve) || ve.Fields["milestone_seq"] == "" {
		t.Errorf("milestone with no milestones: %v", err)
	}
}

func TestValidateLabelNames(t *testing.T) {
	if err := validateLabelNames(map[string]string{"red": "Gấp", "blue": strings.Repeat("a", 30)}); err != nil {
		t.Fatalf("good names: %v", err)
	}
	for name, names := range map[string]map[string]string{
		"pink":      {"pink": "x"},
		"31 chars":  {"red": strings.Repeat("a", 31)},
		"invisible": {"red": "a" + string(rune(0x200b))},
	} {
		var ve *ValidationError
		if err := validateLabelNames(names); !errors.As(err, &ve) {
			t.Errorf("%s: want a validation error, got %v", name, err)
		}
	}
}

func TestValidateColumnName(t *testing.T) {
	for name, tc := range map[string]struct {
		in string
		ok bool
	}{"ok": {"Review", true}, "40": {strings.Repeat("a", 40), true}, "41": {strings.Repeat("a", 41), false},
		"blank": {"  ", false}, "rlo": {"a" + string(rune(0x202e)), false}} {
		if err := validateColumnName(tc.in); (err == nil) != tc.ok {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestMilestoneSummaries_PerMilestone(t *testing.T) {
	cols, cards, items := board3(t)
	one, two := 1, 2
	cards[0].MilestoneSeq, cards[1].MilestoneSeq = &one, &one // A (2 of 2 done) and B (1 of 3)
	ms := []entity.Milestone{{Seq: 1}, {Seq: 2}, {Seq: 3}}
	got := MilestoneSummaries(cols, cards, items, ms, time.Now())
	want := []MilestoneProgress{{Seq: 1, Percent: 60, UnitsTotal: 5}, {Seq: 2}, {Seq: 3}}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("milestone %d: got %+v, want %+v (C has no milestone and counts for none)", i, got[i], want[i])
		}
	}
	cards[2].MilestoneSeq = &two
	if got := MilestoneSummaries(cols, cards, items, ms, time.Now()); got[1] != (MilestoneProgress{Seq: 2, Percent: 0, UnitsTotal: 1}) {
		t.Fatalf("C on milestone 2: %+v", got[1])
	}
	if got := MilestoneSummaries(nil, nil, nil, nil, time.Now()); got == nil || len(got) != 0 {
		t.Fatalf("no milestones: %#v, want an empty list", got)
	}
}
