package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// job.nda_version_created (spec 2026-10-20-dot1 D16): who hears of a new NDA version, and what the event leaves out.

func TestCreateNDAVersion_EnqueuesRecipients(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id := e.open(c, templateInput("general-v2"))
	s1 := e.signed(id) // signs version 1, never applies
	f := e.signed(id)
	if _, err := p.Submit(context.Background(), f, id, goodProposal()); err != nil {
		t.Fatal(err)
	}
	marker := "nda" + strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	e.newVersion(c, id, edited(marker))

	rows := e.outbox(id, "job.nda_version_created")
	if len(rows) != 1 {
		t.Fatalf("job.nda_version_created events = %d, want 1", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], "event_id", "schema_version", "job_id", "job_title", "client_id", "version", "recipient_ids", "occurred_at")
	var got []string
	for _, x := range rows[0].Fields["recipient_ids"].([]any) {
		got = append(got, x.(string))
	}
	// sorted in the payload itself, and the owner is never a recipient
	if rows[0].Fields["version"] != float64(2) || !slices.Equal(got, sortedStrings(f.AccountID, s1.AccountID)) ||
		rows[0].Fields["client_id"] != c.AccountID.String() {
		t.Fatalf("payload = %s", rows[0].Raw)
	}
	if strings.Contains(rows[0].Raw, marker) || strings.Contains(rows[0].Raw, "5000000") {
		t.Fatalf("payload carries NDA content: %s", rows[0].Raw)
	}
}

func TestCreateNDAVersion_NoSigners_EventWithEmptyList(t *testing.T) {
	e, c := newEnv(t), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	e.newVersion(c, id, edited("A"))
	rows := e.outbox(id, "job.nda_version_created")
	if len(rows) != 1 || !strings.Contains(strings.ReplaceAll(rows[0].Raw, " ", ""), `"recipient_ids":[]`) {
		t.Fatalf("events = %+v, want one with \"recipient_ids\":[]", rows)
	}
}

func TestCreateNDAVersion_Failed_NoEvent(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	e.signed(id)
	stale, err := e.jobs.PreviewNDAVersion(ctx, c, id, edited("B"))
	if err != nil {
		t.Fatal(err)
	}
	e.newVersion(c, id, edited("A"))
	if _, err := e.jobs.CreateNDAVersion(ctx, c, id, edited("B"), stale.BaseVersion, stale.Terms.Hash, true, "ua"); !errors.Is(err, ErrNDAChanged) {
		t.Fatalf("stale base err = %v, want ErrNDAChanged", err)
	}
	if _, err := e.jobs.CreateNDAVersion(ctx, c, id, edited("A"), 2, "00", true, "ua"); !errors.Is(err, ErrNDAUnchanged) {
		t.Fatalf("same text err = %v, want ErrNDAUnchanged", err)
	}
	if n := len(e.outbox(id, "job.nda_version_created")); n != 1 {
		t.Fatalf("job.nda_version_created events = %d, want only the one of version 2", n)
	}
}
