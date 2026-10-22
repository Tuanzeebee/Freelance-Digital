package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Task boards (plan 2026-10-21-dot2-phan-b, T3).

type boardEnv struct {
	*contractEnv
	boards *BoardUsecase
}

func newBoardEnv(t *testing.T) *boardEnv {
	e := newContractEnv(t)
	return &boardEnv{contractEnv: e, boards: NewBoardUsecase(repository.NewStore(e.pool))}
}

// signedContract is a contract both sides signed: its client, freelancer, job and id.
func (e *boardEnv) signedContract() (c, f Viewer, jobID, id uuid.UUID) {
	e.t.Helper()
	c, f, jobID, cv := e.ready(validInput(tagOf()))
	if _, err := e.sign(c, cv); err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.sign(f, cv); err != nil {
		e.t.Fatal(err)
	}
	return c, f, jobID, cv.Contract.ID
}

// withBoard is signedContract plus a "code" board created by the freelancer.
func (e *boardEnv) withBoard() (c, f Viewer, jobID, id uuid.UUID, v *BoardView) {
	e.t.Helper()
	c, f, jobID, id = e.signedContract()
	v, err := e.boards.Create(context.Background(), f, id, "code", "EN")
	if err != nil {
		e.t.Fatalf("Create: %v", err)
	}
	return c, f, jobID, id, v
}

func (v *BoardView) column(name string) BoardColumnView {
	for _, c := range v.Columns {
		if c.Name == name {
			return c
		}
	}
	panic("no column " + name)
}

func (v *BoardView) titles(col string) []string {
	var out []string
	for _, c := range v.column(col).Cards {
		out = append(out, c.Title)
	}
	return out
}

func (e *boardEnv) mustCard(f Viewer, id, col uuid.UUID, title string) uuid.UUID {
	e.t.Helper()
	v, err := e.boards.AddCard(context.Background(), f, id, col, title)
	if err != nil {
		e.t.Fatalf("AddCard %q: %v", title, err)
	}
	for _, c := range v.Columns {
		for _, card := range c.Cards {
			if card.Title == title {
				return card.ID
			}
		}
	}
	e.t.Fatalf("card %q not in the view", title)
	return uuid.Nil
}

func (e *boardEnv) events(id uuid.UUID) (actions []string) {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT action FROM job.board_events WHERE contract_id = $1 ORDER BY at, id`, id)
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var a string
		_ = rows.Scan(&a)
		actions = append(actions, a)
	}
	return actions
}

func (e *boardEnv) mustMove(f Viewer, id, card, col uuid.UUID, pos int) *BoardView {
	e.t.Helper()
	v, err := e.boards.MoveCard(context.Background(), f, id, card, col, pos)
	if err != nil {
		e.t.Fatalf("MoveCard: %v", err)
	}
	return v
}

func TestBoardCreate_FreelancerOnSigned_ColumnsFromTemplate(t *testing.T) {
	e := newBoardEnv(t)
	_, f, _, id := e.signedContract()
	v, err := e.boards.Create(context.Background(), f, id, "uiux", "VN")
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for i, c := range v.Columns {
		names = append(names, c.Name)
		if c.Position != i || c.IsDone != (i == 3) {
			t.Fatalf("column %d = %+v", i, c.BoardColumn)
		}
	}
	if !slices.Equal(names, []string{"Ý tưởng", "Phác thảo", "Chỉnh sửa", "Duyệt"}) {
		t.Fatalf("columns = %v", names)
	}
	if v.Board == nil || v.Board.Template != "uiux" || v.MyRole != partyFreelancer || v.Locked || v.Summary.Percent != 0 || len(v.Milestones) != 1 {
		t.Fatalf("view = %+v", v)
	}
	if v.SuggestedTemplate != "uiux" { // validInput is a design job
		t.Fatalf("suggested = %q", v.SuggestedTemplate)
	}
	if got := e.events(id); !slices.Equal(got, []string{"board_created"}) {
		t.Fatalf("events = %v", got)
	}
	// bad template or language
	for _, tc := range [][2]string{{"kanban", "VN"}, {"code", "FR"}} {
		var ve *ValidationError
		if _, err := e.boards.Create(context.Background(), f, id, tc[0], tc[1]); !errors.As(err, &ve) {
			t.Errorf("%v: want a validation error, got %v", tc, err)
		}
	}
}

func TestBoardCreate_ClientOrUnsigned_Refused(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, _, id := e.signedContract()
	if _, err := e.boards.Create(ctx, c, id, "code", "EN"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("client creates: %v, want ErrForbidden", err)
	}
	if _, err := e.boards.Create(ctx, freelancerViewer(), id, "code", "EN"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger creates: %v, want ErrNotFound", err)
	}
	if _, err := e.boards.Create(ctx, f, id, "code", "EN"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.boards.Create(ctx, f, id, "uiux", "EN"); !errors.Is(err, ErrBoardExists) {
		t.Fatalf("second board: %v, want ErrBoardExists", err)
	}
	// a contract that is only sent
	_, f2, _, cv := e.sent()
	if _, err := e.boards.Create(ctx, f2, cv.Contract.ID, "code", "EN"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("board on a sent contract: %v, want ErrInvalidState", err)
	}
}

func TestBoardGet_ClientAndModeratorReadOnly_StrangerNotFound(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, _, id, v := e.withBoard()
	col := v.Columns[0].ID
	e.mustCard(f, id, col, "A")
	got, err := e.boards.Get(ctx, &c, id)
	if err != nil || got.MyRole != partyClient || len(got.Columns[0].Cards) != 1 {
		t.Fatalf("client Get: %v %+v", err, got)
	}
	mod := modViewer()
	if got, err = e.boards.Get(ctx, &mod, id); err != nil || got.MyRole != roleModerator {
		t.Fatalf("moderator Get: %v", err)
	}
	stranger := freelancerViewer()
	if _, err = e.boards.Get(ctx, &stranger, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger Get: %v, want ErrNotFound", err)
	}
	if _, err = e.boards.Get(ctx, nil, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("anonymous Get: %v", err)
	}
	for name, who := range map[string]Viewer{"client": c, "moderator": mod} {
		if _, err := e.boards.AddCard(ctx, who, id, col, "x"); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s writes: %v, want ErrForbidden", name, err)
		}
	}
	if _, err := e.boards.AddCard(ctx, stranger, id, col, "x"); !errors.Is(err, ErrNotFound) {
		t.Errorf("stranger writes: %v, want ErrNotFound", err)
	}
	// a signed contract without a board: the view says so
	_, f2, _, id2 := e.signedContract()
	if got, err = e.boards.Get(ctx, &f2, id2); err != nil || got.Board != nil || len(got.Columns) != 0 {
		t.Fatalf("no board yet: %v %+v", err, got)
	}
}

func TestBoardColumns_LimitSix_DeleteOnlyEmpty_DoneKept(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	_, f, _, id, v := e.withBoard() // 4 columns
	for _, name := range []string{"Five", "Six"} {
		var err error
		if v, err = e.boards.AddColumn(ctx, f, id, name); err != nil {
			t.Fatal(err)
		}
	}
	var ve *ValidationError
	if _, err := e.boards.AddColumn(ctx, f, id, "Seven"); !errors.As(err, &ve) || ve.Fields["columns"] == "" {
		t.Fatalf("seventh column: %v", err)
	}
	if _, err := e.boards.AddColumn(ctx, f, id, " "); !errors.As(err, &ve) {
		t.Fatalf("blank name: %v", err)
	}
	six := v.column("Six")
	card := e.mustCard(f, id, six.ID, "stays")
	if _, err := e.boards.DeleteColumn(ctx, f, id, six.ID); !errors.Is(err, ErrColumnNotEmpty) {
		t.Fatalf("delete a column with a card: %v", err)
	}
	// an archived card still counts as in the column
	if _, err := e.boards.ArchiveCard(ctx, f, id, card); err != nil {
		t.Fatal(err)
	}
	if _, err := e.boards.DeleteColumn(ctx, f, id, six.ID); !errors.Is(err, ErrColumnNotEmpty) {
		t.Fatalf("delete a column with an archived card: %v", err)
	}
	if _, err := e.boards.DeleteColumn(ctx, f, id, v.column("Done").ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("delete the done column: %v", err)
	}
	v, err := e.boards.DeleteColumn(ctx, f, id, v.column("Five").ID)
	if err != nil {
		t.Fatal(err)
	}
	for i, c := range v.Columns {
		if c.Position != i {
			t.Fatalf("positions after delete: %+v", v.Columns)
		}
	}
	if v, err = e.boards.RenameColumn(ctx, f, id, v.column("Six").ID, "Sixth"); err != nil || len(v.Columns) != 5 {
		t.Fatalf("rename: %v", err)
	}
	if v, err = e.boards.MoveColumn(ctx, f, id, v.column("Sixth").ID, 0); err != nil || v.Columns[0].Name != "Sixth" || v.Columns[1].Name != "To do" {
		t.Fatalf("move column: %v %+v", err, v.Columns)
	}
	for i, c := range v.Columns {
		if c.Position != i {
			t.Fatalf("positions after move: %+v", v.Columns)
		}
	}
}

func TestBoardMarkDone_MovesTheMark(t *testing.T) {
	e := newBoardEnv(t)
	_, f, _, id, v := e.withBoard()
	v, err := e.boards.MarkDone(context.Background(), f, id, v.column("Review").ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range v.Columns {
		if c.IsDone != (c.Name == "Review") {
			t.Fatalf("done marks = %+v", v.Columns)
		}
	}
	if _, err := e.boards.MarkDone(context.Background(), f, id, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown column: %v", err)
	}
}

func TestBoardMoveCard_RenumbersBothColumns(t *testing.T) {
	e := newBoardEnv(t)
	_, f, _, id, v := e.withBoard()
	todo, doing := v.column("To do").ID, v.column("In progress").ID
	a, b, c := e.mustCard(f, id, todo, "a"), e.mustCard(f, id, todo, "b"), e.mustCard(f, id, todo, "c")
	d := e.mustCard(f, id, doing, "d")
	v = e.mustMove(f, id, b, doing, 0)
	if !slices.Equal(v.titles("To do"), []string{"a", "c"}) || !slices.Equal(v.titles("In progress"), []string{"b", "d"}) {
		t.Fatalf("after b -> doing@0: %v / %v", v.titles("To do"), v.titles("In progress"))
	}
	for _, col := range v.Columns {
		for i, card := range col.Cards {
			if card.Position != i {
				t.Fatalf("%s positions: %+v", col.Name, col.Cards)
			}
		}
	}
	v = e.mustMove(f, id, a, todo, 99) // within the column, past the end
	if !slices.Equal(v.titles("To do"), []string{"c", "a"}) {
		t.Fatalf("a to the bottom: %v", v.titles("To do"))
	}
	v = e.mustMove(f, id, d, v.column("Done").ID, 0)
	if !slices.Equal(v.titles("Done"), []string{"d"}) || !slices.Equal(v.titles("In progress"), []string{"b"}) {
		t.Fatalf("d to done: %v", v.titles("Done"))
	}
	if got := e.events(id); !slices.Equal(got[len(got)-3:], []string{"card_moved", "card_reordered", "card_done"}) {
		t.Fatalf("events = %v", got)
	}
	_ = c
}

func TestBoardMoveCard_Concurrent_PositionsStayContiguous(t *testing.T) {
	e := newBoardEnv(t)
	_, f, _, id, v := e.withBoard()
	todo, doing := v.column("To do").ID, v.column("In progress").ID
	var cards []uuid.UUID
	for i := range 8 {
		cards = append(cards, e.mustCard(f, id, todo, fmt.Sprintf("c%d", i)))
	}
	var wg sync.WaitGroup
	errs := make(chan error, len(cards))
	for i, card := range cards { // two tabs of the same freelancer: every card moves at once
		wg.Add(1)
		go func() {
			defer wg.Done()
			col, pos := doing, 0
			if i%2 == 1 {
				col, pos = todo, 0
			}
			_, err := e.boards.MoveCard(context.Background(), f, id, card, col, pos)
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	got, err := e.boards.Get(context.Background(), &f, id)
	if err != nil {
		t.Fatal(err)
	}
	for _, col := range got.Columns {
		seen := map[int]bool{}
		for i, card := range col.Cards {
			if card.Position != i || seen[card.Position] {
				t.Fatalf("%s positions not 0..n-1: %+v", col.Name, col.Cards)
			}
			seen[card.Position] = true
		}
	}
	if len(got.column("To do").Cards) != 4 || len(got.column("In progress").Cards) != 4 {
		t.Fatalf("cards lost: %d / %d", len(got.column("To do").Cards), len(got.column("In progress").Cards))
	}
}

func TestBoardMoveCard_ForeignColumn_NotFound(t *testing.T) {
	e := newBoardEnv(t)
	_, f, _, id, v := e.withBoard()
	card := e.mustCard(f, id, v.Columns[0].ID, "a")
	_, f2, _, id2, v2 := e.withBoard()
	before := len(e.events(id))
	if _, err := e.boards.MoveCard(context.Background(), f, id, card, v2.Columns[1].ID, 0); !errors.Is(err, ErrNotFound) {
		t.Fatalf("column of another board: %v, want ErrNotFound", err)
	}
	if _, err := e.boards.MoveCard(context.Background(), f2, id2, card, v2.Columns[1].ID, 0); !errors.Is(err, ErrNotFound) {
		t.Fatalf("card of another board: %v, want ErrNotFound", err)
	}
	if len(e.events(id)) != before {
		t.Fatal("a refused move wrote an event")
	}
}

func TestBoardArchiveRestore_BackToItsColumn_NotCounted(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, _, id, v := e.withBoard()
	done, doing := v.column("Done").ID, v.column("In progress").ID
	a := e.mustCard(f, id, done, "a")
	b := e.mustCard(f, id, doing, "b")
	e.mustCard(f, id, doing, "c")
	v, err := e.boards.ArchiveCard(ctx, f, id, a)
	if err != nil {
		t.Fatal(err)
	}
	if v.Summary.UnitsTotal != 2 || v.Summary.Percent != 0 || len(v.column("Done").Cards) != 0 || len(v.Archived) != 1 {
		t.Fatalf("after archiving the done card: %+v archived=%d", v.Summary, len(v.Archived))
	}
	if cv, err := e.boards.Get(ctx, &c, id); err != nil || len(cv.Archived) != 1 {
		t.Fatalf("the client reads the archive: %v", err)
	}
	if _, err = e.boards.UpdateCard(ctx, f, id, a, CardInput{Title: "x"}); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("edit an archived card: %v", err)
	}
	if _, err = e.boards.ArchiveCard(ctx, f, id, a); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("archive twice: %v", err)
	}
	e.mustMove(f, id, b, doing, 1) // the archived card does not hold a slot
	if v, err = e.boards.RestoreCard(ctx, f, id, a); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(v.titles("Done"), []string{"a"}) || v.Summary.UnitsTotal != 3 || v.Summary.Percent != 33 || len(v.Archived) != 0 {
		t.Fatalf("after restore: done=%v %+v", v.titles("Done"), v.Summary)
	}
	if _, err = e.boards.RestoreCard(ctx, f, id, a); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("restore a live card: %v", err)
	}
	// restored to the bottom of a column that has cards
	v = e.mustMove(f, id, a, doing, 0)
	if _, err = e.boards.ArchiveCard(ctx, f, id, b); err != nil {
		t.Fatal(err)
	}
	if v, err = e.boards.RestoreCard(ctx, f, id, b); err != nil || !slices.Equal(v.titles("In progress"), []string{"a", "c", "b"}) {
		t.Fatalf("restore to the bottom: %v %v", err, v.titles("In progress"))
	}
}

func TestBoardUpdateCard_ChecklistTick_LogsCheckedEvent(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	_, f, _, id, v := e.withBoard()
	card := e.mustCard(f, id, v.Columns[0].ID, "page")
	due, seq := "2026-12-01", 1
	in := CardInput{Title: " Trang chủ ", Description: "mô tả", DueDate: &due, Labels: []string{"red"}, MilestoneSeq: &seq,
		Checklist: []ChecklistInput{{Text: "one"}, {Text: "two"}}}
	v, err := e.boards.UpdateCard(ctx, f, id, card, in)
	if err != nil {
		t.Fatal(err)
	}
	got := v.Columns[0].Cards[0]
	if got.Title != "Trang chủ" || *got.DueDate != due || got.Labels[0] != "red" || *got.MilestoneSeq != 1 || len(got.Checklist) != 2 {
		t.Fatalf("card = %+v", got)
	}
	if ev := e.events(id); ev[len(ev)-1] != "card_updated" {
		t.Fatalf("a plain edit logs %v", ev)
	}
	// tick the first item, keep the ids
	in.Checklist = []ChecklistInput{{ID: &got.Checklist[0].ID, Text: "one", Done: true}, {ID: &got.Checklist[1].ID, Text: "two"}}
	v, err = e.boards.UpdateCard(ctx, f, id, card, in)
	if err != nil {
		t.Fatal(err)
	}
	items := v.Columns[0].Cards[0].Checklist
	if items[0].ID != got.Checklist[0].ID || !items[0].Done || items[0].DoneAt == nil || items[1].Done || v.Summary.Percent != 50 {
		t.Fatalf("items = %+v summary %+v", items, v.Summary)
	}
	if ev := e.events(id); ev[len(ev)-1] != "checklist_checked" {
		t.Fatalf("a tick logs %v", ev)
	}
	// saving again with the tick already there is an ordinary edit and keeps the first done_at
	firstAt := items[0].DoneAt
	if v, err = e.boards.UpdateCard(ctx, f, id, card, in); err != nil || !v.Columns[0].Cards[0].Checklist[0].DoneAt.Equal(*firstAt) {
		t.Fatalf("re-save: %v", err)
	}
	if ev := e.events(id); ev[len(ev)-1] != "card_updated" {
		t.Fatalf("a re-save logs %v", ev)
	}
	// invalid input writes nothing
	n := len(e.events(id))
	bad := 9
	in.MilestoneSeq = &bad
	var ve *ValidationError
	if _, err = e.boards.UpdateCard(ctx, f, id, card, in); !errors.As(err, &ve) || ve.Fields["milestone_seq"] == "" {
		t.Fatalf("milestone 9: %v", err)
	}
	if len(e.events(id)) != n {
		t.Fatal("a refused edit wrote an event")
	}
}

// A signed contract ends by termination now (Đợt 3 Q1); its board locks like a cancelled one did.
func TestBoardWrite_ContractTerminated_BoardLocked(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, _, id, v := e.withBoard()
	card := e.mustCard(f, id, v.Columns[0].ID, "a")
	if _, err := e.cons.Terminate(ctx, c, id, "late", "Freelancer không phản hồi hai tuần."); err != nil {
		t.Fatal(err)
	}
	if _, err := e.boards.MoveCard(ctx, f, id, card, v.Columns[1].ID, 0); !errors.Is(err, ErrBoardLocked) {
		t.Fatalf("move after termination: %v, want ErrBoardLocked", err)
	}
	if _, err := e.boards.AddCard(ctx, f, id, v.Columns[0].ID, "b"); !errors.Is(err, ErrBoardLocked) {
		t.Fatalf("add after termination: %v", err)
	}
	got, err := e.boards.Get(ctx, &c, id)
	if err != nil || !got.Locked || len(got.Columns[0].Cards) != 1 {
		t.Fatalf("read after termination: %v %+v", err, got)
	}
}

func TestBoardWrite_OneEventAndOneOutboxRow(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, jobID, id, v := e.withBoard()
	if rows := e.outbox(jobID, TopicBoardChanged); len(rows) != 1 {
		t.Fatalf("after Create: %d board_changed rows", len(rows))
	}
	card := e.mustCard(f, id, v.Columns[0].ID, "a")
	e.mustMove(f, id, card, v.Columns[1].ID, 0)
	if _, err := e.boards.SetLabels(ctx, f, id, map[string]string{"red": "Gấp", "blue": " "}); err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(jobID, TopicBoardChanged)
	if len(rows) != 4 || len(e.events(id)) != 4 {
		t.Fatalf("after 3 more writes: %d outbox rows, %d events (want 4 and 4)", len(rows), len(e.events(id)))
	}
	for _, r := range rows {
		wantKeys(t, r, "event_id", "schema_version", "job_id", "job_title", "client_id", "contract_id", "recipient_ids", "occurred_at")
		if got := uuidList(t, r, "recipient_ids"); !slices.Equal(got, sortedStrings(c.AccountID, f.AccountID)) {
			t.Fatalf("recipients = %v", got)
		}
	}
	got, _ := e.boards.Get(ctx, &c, id)
	if got.Board.LabelNames["red"] != "Gấp" || len(got.Board.LabelNames) != 1 {
		t.Fatalf("label names = %v", got.Board.LabelNames)
	}
	// a refused write leaves no outbox row
	if _, err := e.boards.AddColumn(ctx, c, id, "nope"); !errors.Is(err, ErrForbidden) {
		t.Fatal(err)
	}
	if len(e.outbox(jobID, TopicBoardChanged)) != 4 {
		t.Fatal("a refused write enqueued an event")
	}
}

func TestBoardTimeline_OnlyProgressActions(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, _, id, v := e.withBoard()
	card := e.mustCard(f, id, v.Columns[0].ID, "a")                 // card_created: shown
	e.mustMove(f, id, card, v.Columns[1].ID, 0)                     // card_moved: shown
	e.mustMove(f, id, card, v.Columns[1].ID, 0)                     // card_reordered: hidden
	e.mustMove(f, id, card, v.Columns[3].ID, 0)                     // card_done: shown
	_, _ = e.boards.RenameColumn(ctx, f, id, v.Columns[2].ID, "QA") // column_renamed: hidden
	_, _ = e.boards.ArchiveCard(ctx, f, id, card)                   // card_archived: hidden
	got, err := e.boards.Get(ctx, &c, id)
	if err != nil {
		t.Fatal(err)
	}
	var actions []string
	for _, ev := range got.Timeline {
		actions = append(actions, ev.Action)
	}
	if !slices.Equal(actions, []string{"card_done", "card_moved", "card_created"}) { // newest first
		t.Fatalf("timeline = %v", actions)
	}
}

func TestBoardCards_LimitActive300(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	_, f, _, id, v := e.withBoard()
	col := v.Columns[0].ID
	if _, err := e.pool.Exec(ctx, `INSERT INTO job.board_cards (id, contract_id, column_id, position, title, created_at, updated_at)
		SELECT gen_random_uuid(), $1, $2, g, 'c' || g, now(), now() FROM generate_series(0, 298) g`, id, col); err != nil {
		t.Fatal(err)
	}
	var err error
	if v, err = e.boards.AddCard(ctx, f, id, col, "the 300th"); err != nil || v.Summary.CardsPerColumn[col] != 300 {
		t.Fatalf("300th card: %v", err)
	}
	var ve *ValidationError
	if _, err = e.boards.AddCard(ctx, f, id, col, "the 301st"); !errors.As(err, &ve) || ve.Fields["cards"] == "" {
		t.Fatalf("301st card: %v", err)
	}
	// archived cards do not count, but restoring one past the limit does not get around it
	last := v.Columns[0].Cards[299].ID
	if _, err = e.boards.ArchiveCard(ctx, f, id, last); err != nil {
		t.Fatal(err)
	}
	if _, err = e.boards.AddCard(ctx, f, id, col, "fills the slot"); err != nil {
		t.Fatal(err)
	}
	if _, err = e.boards.RestoreCard(ctx, f, id, last); !errors.As(err, &ve) {
		t.Fatalf("restore past the limit: %v", err)
	}
}

func TestChain_BoardEvents_ChainedUnderContract_ProofHasNoCardText(t *testing.T) {
	e := newBoardEnv(t)
	ch := NewChainUsecase(repository.NewStore(e.pool), 15*time.Minute, "https://testnet.snowtrace.io")
	ctx := context.Background()
	_, f, _, id, v := e.withBoard()
	card := e.mustCard(f, id, v.Columns[0].ID, "Mật khẩu của khách hàng")
	e.mustMove(f, id, card, v.Columns[3].ID, 0)
	e.run(ch)
	chain := e.chainOf(subjectContract, id)
	if i := VerifyChainEvents(chain); i != -1 {
		t.Fatalf("contract chain broken at %d", i)
	}
	if n := strings.Count(strings.Join(kinds(chain), ","), kindBoardEvent); n != 3 { // board_created, card_created, card_done
		t.Fatalf("chain kinds = %v, want 3 board events", kinds(chain))
	}
	p, err := ch.ContractProof(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(p)
	for _, secret := range []string{"Mật khẩu", "khách hàng", f.AccountID.String()} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("proof leaks %q: %s", secret, raw)
		}
	}
}

func TestContractMine_SignedWithBoard_CarriesPercent(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	c, f, _, id, v := e.withBoard()
	list := func(v Viewer, role string) ContractListItem {
		items, err := e.cons.Mine(ctx, v, role)
		if err != nil {
			t.Fatal(err)
		}
		for _, it := range items {
			if it.Contract.ID == id {
				return it
			}
		}
		t.Fatalf("contract %s not in /me/contracts", id)
		return ContractListItem{}
	}
	if it := list(c, partyClient); it.Board == nil || it.Board.Percent != 0 || it.Board.Overdue != 0 {
		t.Fatalf("fresh board = %+v", it.Board)
	}
	yesterday := time.Now().In(vnLoc).AddDate(0, 0, -1).Format(time.DateOnly)
	a, b := e.mustCard(f, id, v.Columns[0].ID, "a"), e.mustCard(f, id, v.Columns[0].ID, "b")
	if _, err := e.boards.UpdateCard(ctx, f, id, b, CardInput{Title: "b", DueDate: &yesterday}); err != nil {
		t.Fatal(err)
	}
	e.mustMove(f, id, a, v.Columns[3].ID, 0)
	for _, it := range []ContractListItem{list(c, partyClient), list(f, partyFreelancer)} {
		if it.Board == nil || it.Board.Percent != 50 || it.Board.Overdue != 1 {
			t.Fatalf("board brief = %+v, want 50%% and 1 overdue", it.Board)
		}
	}
	// a signed contract with no board has no brief
	c2, _, _, id2 := e.signedContract()
	items, err := e.cons.Mine(ctx, c2, partyClient)
	if err != nil || len(items) == 0 || items[0].Contract.ID != id2 || items[0].Board != nil {
		t.Fatalf("no board: %v %+v", err, items)
	}
}

func TestBoardUpdateCard_RepeatedChecklistID_NewItemNotA500(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	_, f, _, id, v := e.withBoard()
	card := e.mustCard(f, id, v.Columns[0].ID, "page")
	v, err := e.boards.UpdateCard(ctx, f, id, card, CardInput{Title: "page", Checklist: []ChecklistInput{{Text: "one"}}})
	if err != nil {
		t.Fatal(err)
	}
	known := v.Columns[0].Cards[0].Checklist[0].ID
	// a client that sends the same item id twice, or an id from another card, must not hit the primary key
	other := uuid.New()
	in := CardInput{Title: "page", Checklist: []ChecklistInput{{ID: &known, Text: "one"}, {ID: &known, Text: "copy"}, {ID: &other, Text: "stray"}}}
	v, err = e.boards.UpdateCard(ctx, f, id, card, in)
	if err != nil {
		t.Fatalf("repeated item id: %v", err)
	}
	items := v.Columns[0].Cards[0].Checklist
	if len(items) != 3 || items[0].ID != known || items[1].ID == known || items[2].ID == other {
		t.Fatalf("items = %+v, want the first to keep %s and the others to get fresh ids", items, known)
	}
}
