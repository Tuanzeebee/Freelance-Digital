package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Progress update links (delivery Phase 4, O6): up to three https links, kept as evidence, never in an
// event, and an update without links keeps the chain payload it always had.

func TestValidateProgress_Links(t *testing.T) {
	now := vnTime(2026, 10, 22, 9, 0)
	for _, tc := range []struct {
		name  string
		links []string
		field string
	}{
		{"none", nil, ""},
		{"three", []string{"https://a.com/1", "https://github.com/a/b/commit/1a2b", "https://www.figma.com/file/x"}, ""},
		{"four", []string{"https://a.com/1", "https://a.com/2", "https://a.com/3", "https://a.com/4"}, "links"},
		{"http", []string{"http://a.com"}, "links[0]"},
		{"password", []string{"https://a.com", "https://u:p@a.com"}, "links[1]"},
		{"empty", []string{""}, "links[0]"},
	} {
		wantField(t, validateProgress("Đúng tiến độ.", nil, tc.links, now), tc.field, tc.name)
	}
}

// chainedHash is the payload hash the chain stored for a progress update.
func (e *contractEnv) chainedHash(updateID uuid.UUID) []byte {
	e.t.Helper()
	var h []byte
	if err := e.pool.QueryRow(context.Background(), `SELECT payload_hash FROM job.chain_events WHERE source_key = $1`,
		"progress_update:"+updateID.String()).Scan(&h); err != nil {
		e.t.Fatal(err)
	}
	return h
}

func TestUpdateProgress_Links_StoredShownNotInEvent_ChainKeepsOldPayload(t *testing.T) {
	e, ch := newChainEnv(t)
	ctx := context.Background()
	_, f, jobID, cv := e.hired(validInput(tagOf()))
	id := cv.Contract.ID
	links := []string{" https://github.com/a/b/commit/1a2b ", "https://www.figma.com/file/x?version-id=9"}
	if _, err := e.cons.UpdateProgress(ctx, f, id, "Xong phần đăng nhập.", nil, nil); err != nil {
		t.Fatal(err)
	}
	got, err := e.cons.UpdateProgress(ctx, f, id, "Xong trang chủ.", nil, links)
	if err != nil {
		t.Fatal(err)
	}
	newest, older := got.Progress.Updates[0], got.Progress.Updates[1]
	if !slices.Equal(newest.Links, []string{"https://github.com/a/b/commit/1a2b", "https://www.figma.com/file/x?version-id=9"}) || older.Links == nil || len(older.Links) != 0 {
		t.Fatalf("links shown = %v and %v", newest.Links, older.Links)
	}
	for _, ev := range e.outbox(jobID, TopicContractProgress) {
		if _, ok := ev.Fields["links"]; ok || strings.Contains(ev.Raw, "figma") {
			t.Fatalf("a link went into the event: %s", ev.Raw)
		}
	}
	var ve *ValidationError
	if _, err := e.cons.UpdateProgress(ctx, f, id, "x", nil, []string{"https://a.com/1", "https://a.com/2", "https://a.com/3", "https://a.com/4"}); !errors.As(err, &ve) || ve.Fields["links"] == "" {
		t.Fatalf("four links: %v", err)
	}
	if n := e.count("contract_progress_updates", id); n != 2 {
		t.Fatalf("%d updates, want 2", n)
	}

	// the chain: the update without links hashes exactly as before 0020, the other one includes its links
	e.run(ch)
	rows, err := e.pool.Query(ctx, `SELECT id, account_id, note, at, links = '[]'::jsonb FROM job.contract_progress_updates WHERE contract_id = $1`, id)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var uid, account uuid.UUID
		var note string
		var at time.Time
		var none bool
		if err := rows.Scan(&uid, &account, &note, &at, &none); err != nil {
			t.Fatal(err)
		}
		payload := map[string]any{"id": uid, "account_id": account, "note": note, "expected_date": "",
			"at": at.UTC().Format("2006-01-02T15:04:05.000000Z")}
		if !none {
			payload["links"] = newest.Links
		}
		raw, _ := json.Marshal(payload)
		want, err := payloadHash(raw)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(e.chainedHash(uid), want) {
			t.Fatalf("update %s (links: %v): chained payload hash differs from the expected payload", uid, !none)
		}
	}
}
