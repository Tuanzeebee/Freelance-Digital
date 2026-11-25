package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Retention holds (ADR-062 G1-G5): a held contract keeps its delivered files through retention.

// closedTwoFiles is a completed one-milestone contract that delivered a.pdf and b.pdf and closed 366 days ago.
func (e *deliveryEnv) closedTwoFiles() (c, f Viewer, id uuid.UUID, a, b *entity.Attachment) {
	e.t.Helper()
	ctx := context.Background()
	c, f, _, id = e.hiredWith(1, 0)
	a, b = e.file(f, id, 1, "a.pdf", ndaPDF), e.file(f, id, 1, "b.pdf", ndaPDF)
	d := milestoneOf(e.deliver(f, id, 1, a, b), 1).Deliveries[0]
	if _, err := e.cons.AcceptDelivery(ctx, c, id, d.ID); err != nil {
		e.t.Fatalf("accept: %v", err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE job.contracts SET closed_at = closed_at - interval '366 days' WHERE id = $1`, id); err != nil {
		e.t.Fatal(err)
	}
	return c, f, id, a, b
}

func (e *deliveryEnv) hold(v Viewer, id uuid.UUID) *entity.RetentionHold {
	e.t.Helper()
	h, err := e.att.PlaceHold(context.Background(), v, id, HoldInput{ReasonCode: "legal_request", ReasonText: "Công an yêu cầu giữ"})
	if err != nil {
		e.t.Fatalf("PlaceHold: %v", err)
	}
	return h
}

func TestHold_ModeratorPlaces_RetentionSkipsDeliveredFiles(t *testing.T) {
	e := newDeliveryEnv(t)
	_, _, held, a, b := e.closedTwoFiles()
	_, _, free, x, _ := e.closedTwoFiles()
	h := e.hold(modViewer(), held)
	if h.Source != "moderator" || h.ContractID != held || h.ReleasedAt != nil {
		t.Fatalf("hold: %+v", h)
	}
	e.retention(false, time.Now().UTC())
	for _, f := range []*entity.Attachment{a, b} {
		if _, purged, _ := e.row(f.ID); purged || !e.hasObject(f) {
			t.Fatalf("held file %s purged", f.Filename)
		}
	}
	if _, purged, _ := e.row(x.ID); !purged || e.hasObject(x) {
		t.Fatalf("unheld contract %s: file kept", free)
	}
}

func TestHold_Released_NextRoundPurges(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, id, a, _ := e.closedTwoFiles()
	h := e.hold(modViewer(), id)
	r, err := e.att.ReleaseHold(ctx, modViewer(), h.ID, "Đã có văn bản kết thúc yêu cầu")
	if err != nil || r.ReleasedAt == nil || r.ReleaseReason == "" {
		t.Fatalf("release: %v %+v", err, r)
	}
	if _, err := e.att.ReleaseHold(ctx, modViewer(), h.ID, "lần hai"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("second release: %v, want ErrInvalidState", err)
	}
	e.retention(false, time.Now().UTC())
	if _, purged, _ := e.row(a.ID); !purged {
		t.Fatal("released hold: file still kept")
	}
}

func TestHold_SameModeratorReleases_Forbidden(t *testing.T) {
	e := newDeliveryEnv(t)
	_, _, id, _, _ := e.closedTwoFiles()
	mod := modViewer()
	h := e.hold(mod, id)
	if _, err := e.att.ReleaseHold(context.Background(), mod, h.ID, "tự gỡ"); !errors.Is(err, ErrSameModerator) {
		t.Fatalf("same moderator: %v, want ErrSameModerator", err)
	}
}

// A round transaction removing a.pdf holds a.pdf FOR UPDATE and the contract FOR SHARE (Tx.LockDeliveredDue).
// A hold placed then waits for that one transaction: a.pdf goes, b.pdf, which the round had not taken,
// stays (G4: at most the single in-flight file is lost).
func TestHold_PlacedDuringPurgeRound_OnlyInFlightFileLost(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, id, a, b := e.closedTwoFiles()
	round, err := e.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer round.Rollback(ctx) //nolint:errcheck
	if _, err := round.Exec(ctx, `SELECT id FROM job.attachments WHERE id = $1 FOR UPDATE`, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := round.Exec(ctx, `SELECT id FROM job.contracts WHERE id = $1 FOR SHARE`, id); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		_, err := e.att.PlaceHold(ctx, modViewer(), id, HoldInput{ReasonCode: "dispute", ReasonText: "Hai bên tranh chấp"})
		done <- err
	}()
	select {
	case err := <-done:
		t.Fatalf("hold did not wait for the in-flight purge: %v", err)
	case <-time.After(300 * time.Millisecond):
	}
	if _, err := round.Exec(ctx, `UPDATE job.attachments SET object_purged_at = now() WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	if err := round.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatalf("PlaceHold: %v", err)
	}
	e.retention(false, time.Now().UTC())
	if _, purged, _ := e.row(b.ID); purged || !e.hasObject(b) {
		t.Fatal("b.pdf purged after the hold")
	}
}

// While a hold is being placed (contract row FOR UPDATE, not committed yet) a round removes none of the
// contract's files; if that hold is rolled back, the next round purges them.
func TestHold_BeingPlaced_RoundSkipsContract(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, id, a, b := e.closedTwoFiles()
	placing, err := e.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := placing.Exec(ctx, `SELECT id FROM job.contracts WHERE id = $1 FOR UPDATE`, id); err != nil {
		t.Fatal(err)
	}
	e.retention(false, time.Now().UTC())
	for _, f := range []*entity.Attachment{a, b} {
		if _, purged, _ := e.row(f.ID); purged || !e.hasObject(f) {
			t.Fatalf("%s purged while a hold was being placed", f.Filename)
		}
	}
	if err := placing.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	e.retention(false, time.Now().UTC())
	if _, purged, _ := e.row(a.ID); !purged {
		t.Fatal("no hold after all: the next round must purge")
	}
}

func TestHold_PartyOrStranger_Forbidden(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, id, _, _ := e.closedTwoFiles()
	h := e.hold(modViewer(), id)
	for _, v := range []Viewer{c, f, clientViewer()} {
		if _, err := e.att.PlaceHold(ctx, v, id, HoldInput{ReasonCode: "other", ReasonText: "x"}); !errors.Is(err, ErrForbidden) {
			t.Errorf("PlaceHold by %v: %v", v.Roles, err)
		}
		if _, err := e.att.Holds(ctx, v, id); !errors.Is(err, ErrForbidden) {
			t.Errorf("Holds by %v: %v", v.Roles, err)
		}
		if _, err := e.att.ReleaseHold(ctx, v, h.ID, "x"); !errors.Is(err, ErrForbidden) {
			t.Errorf("ReleaseHold by %v: %v", v.Roles, err)
		}
	}
	if _, err := e.att.PlaceHold(ctx, modViewer(), uuid.New(), HoldInput{ReasonCode: "other", ReasonText: "x"}); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown contract: %v", err)
	}
	hs, err := e.att.Holds(ctx, modViewer(), id)
	if err != nil || len(hs) != 1 || hs[0].ID != h.ID {
		t.Fatalf("Holds: %v %+v", err, hs)
	}
}

func TestHold_ReleaseDisputeCaseHoldByRoute_InvalidState(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, id, _, _ := e.closedTwoFiles()
	hid := uuid.New()
	if _, err := e.pool.Exec(ctx, `INSERT INTO job.retention_holds (id, contract_id, source, source_ref, reason_code, reason_text, placed_at)
		VALUES ($1, $2, 'dispute_case', 'JD-0001', 'dispute', 'vụ tranh chấp', now())`, hid, id); err != nil {
		t.Fatal(err)
	}
	if _, err := e.att.ReleaseHold(ctx, modViewer(), hid, "gỡ tay"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("release a case hold by hand: %v, want ErrInvalidState", err)
	}
}

func TestHold_ValidateInput(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, id, _, _ := e.closedTwoFiles()
	for _, tc := range []struct {
		in    HoldInput
		field string
	}{
		{HoldInput{ReasonCode: "court", ReasonText: "x"}, "reason_code"},
		{HoldInput{ReasonCode: "other", ReasonText: " "}, "reason_text"},
		{HoldInput{ReasonCode: "other", ReasonText: strings.Repeat("a", 501)}, "reason_text"},
	} {
		_, err := e.att.PlaceHold(ctx, modViewer(), id, tc.in)
		var ve *ValidationError
		if !errors.As(err, &ve) || ve.Fields[tc.field] == "" {
			t.Errorf("%+v: %v, want field %s", tc.in, err, tc.field)
		}
	}
	h := e.hold(modViewer(), id)
	_, err := e.att.ReleaseHold(ctx, modViewer(), h.ID, "")
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["reason"] == "" {
		t.Errorf("empty release reason: %v", err)
	}
}
