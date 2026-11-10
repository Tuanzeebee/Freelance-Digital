package usecase

import (
	"bytes"
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Retention of delivery files (D13, Phase 6): unsubmitted files go after 30 days (never-completed ones
// after a day), delivered files lose their object 12 months after the contract closed but keep their row,
// hash and the evidence around them; a dry run counts only.

func (e *deliveryEnv) retention(dryRun bool, now time.Time) RetentionResult {
	e.t.Helper()
	e.att.cfg.RetentionDryRun, e.att.cfg.PendingFileRetention, e.att.cfg.DeliveryRetention = dryRun, 30*24*time.Hour, 365*24*time.Hour
	r, err := e.att.Retention(context.Background(), now)
	if err != nil {
		e.t.Fatal(err)
	}
	return r
}

func (e *deliveryEnv) hasObject(a *entity.Attachment) bool {
	e.blob.mu.Lock()
	defer e.blob.mu.Unlock()
	_, ok := e.blob.objs["att/"+a.StorageKey]
	return ok
}

func (e *deliveryEnv) row(id uuid.UUID) (deleted, purged bool, hash []byte) {
	e.t.Helper()
	if err := e.pool.QueryRow(context.Background(), `SELECT deleted_at IS NOT NULL, object_purged_at IS NOT NULL, content_hash
		FROM job.attachments WHERE id = $1`, id).Scan(&deleted, &purged, &hash); err != nil {
		e.t.Fatal(err)
	}
	return deleted, purged, hash
}

// closedContract is a one-milestone contract completed with a.pdf delivered, plus its unsubmitted files:
// old.pdf (clean 31 days ago), recent.pdf (clean now), never.pdf (declared 31 days ago, never completed)
// and bad.pdf (rejected 31 days ago, strike evidence). The contract closed 366 days ago.
func (e *deliveryEnv) closedContract() (c Viewer, id uuid.UUID, done, old, recent, bad *entity.Attachment, never uuid.UUID) {
	e.t.Helper()
	ctx := context.Background()
	c, f, _, id := e.hiredWith(1, 0)
	old, recent = e.file(f, id, 1, "old.pdf", ndaPDF), e.file(f, id, 1, "recent.pdf", ndaPDF)
	up, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("never.pdf", ndaPDF))
	if err != nil {
		e.t.Fatal(err)
	}
	never = up.Attachment.ID
	eicar := []byte("%PDF-1.4 EICAR")
	upBad, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("bad.pdf", eicar))
	if err != nil {
		e.t.Fatal(err)
	}
	_ = e.blob.Put(ctx, "stg", upBad.Attachment.StorageKey, eicar)
	if bad, err = e.att.CompleteDeliveryFile(ctx, f, id, 1, upBad.Attachment.ID); err != nil || bad.ScanStatus != scanRejected {
		e.t.Fatalf("bad.pdf: %v %+v", err, bad)
	}
	done = e.file(f, id, 1, "a.pdf", ndaPDF)
	d := milestoneOf(e.deliver(f, id, 1, done), 1).Deliveries[0]
	if cv, err := e.cons.AcceptDelivery(ctx, c, id, d.ID); err != nil || cv.Contract.Status != contractCompleted {
		e.t.Fatalf("accept: %v", err)
	}
	for _, q := range []struct {
		sql string
		arg any
	}{
		{`UPDATE job.attachments SET scanned_at = scanned_at - interval '31 days', created_at = created_at - interval '31 days'
			WHERE id = ANY($1)`, []uuid.UUID{old.ID, never, bad.ID}},
		{`UPDATE job.contracts SET closed_at = closed_at - interval '366 days' WHERE id = $1`, id},
	} {
		if _, err := e.pool.Exec(ctx, q.sql, q.arg); err != nil {
			e.t.Fatal(err)
		}
	}
	return c, id, done, old, recent, bad, never
}

func TestRetention_DryRunCounts_ThenRemovesUnsubmitted_PurgesDelivered_KeepsEvidence(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, id, done, old, recent, bad, never := e.closedContract()
	// a contract still signed: its delivered file is never due, however old
	_, f2, _, id2 := e.hiredWith(2, 0)
	live := e.file(f2, id2, 1, "live.pdf", ndaPDF)
	e.deliver(f2, id2, 1, live)
	before := milestoneOf(mustGet(t, e, c, id), 1).Deliveries[0].ManifestHash

	now := time.Now().UTC()
	// the shared test DB holds other tests' rows: compare this test's files only, through their rows
	dry := e.retention(true, now)
	if !dry.DryRun || dry.Removed+dry.Purged != 0 || dry.Due.Unsubmitted < 2 || dry.Due.Delivered < 1 {
		t.Fatalf("dry run: %+v", dry)
	}
	for _, a := range []uuid.UUID{old.ID, never, done.ID} {
		if deleted, purged, _ := e.row(a); deleted || purged {
			t.Fatalf("dry run changed %s", a)
		}
	}
	if !e.hasObject(old) || !e.hasObject(done) {
		t.Fatal("dry run removed an object")
	}

	_, _, hash := e.row(done.ID)
	r := e.retention(false, now)
	if r.DryRun || r.Removed < 2 || r.Purged < 1 {
		t.Fatalf("round: %+v", r)
	}
	for _, tc := range []struct {
		name            string
		id              uuid.UUID
		deleted, purged bool
	}{
		{"old unsubmitted", old.ID, true, false},
		{"never completed", never, true, false},
		{"recent unsubmitted", recent.ID, false, false},
		{"rejected (strike evidence)", bad.ID, false, false},
		{"delivered, contract closed a year ago", done.ID, false, true},
		{"delivered, contract signed", live.ID, false, false},
	} {
		if deleted, purged, _ := e.row(tc.id); deleted != tc.deleted || purged != tc.purged {
			t.Errorf("%s: deleted %v purged %v, want %v %v", tc.name, deleted, purged, tc.deleted, tc.purged)
		}
	}
	if e.hasObject(old) || e.hasObject(done) || !e.hasObject(recent) || !e.hasObject(live) {
		t.Fatal("objects: old and the purged one must be gone, recent and live kept")
	}
	if _, _, h := e.row(done.ID); len(hash) != 32 || !bytes.Equal(h, hash) {
		t.Fatal("the purged file lost its hash")
	}
	// the evidence stays: the view lists the file as expired, the manifest is unchanged; a download is 410
	md := milestoneOf(mustGet(t, e, c, id), 1)
	if md.State != milestoneAccepted || md.Deliveries[0].ManifestHash != before || !md.Deliveries[0].Files[0].Expired {
		t.Fatalf("view after purge: %+v", md.Deliveries[0])
	}
	if _, _, err := e.att.DeliveryFileContent(ctx, &c, id, 1, done.ID, "", ""); !errors.Is(err, ErrFileExpired) {
		t.Fatalf("download after purge: %v", err)
	}
	if n := e.count("delivery_reviews", id); n != 1 {
		t.Fatalf("%d reviews after purge", n)
	}
	// nothing more is due: a second round leaves this test's rows alone
	e.retention(false, now)
	if deleted, purged, _ := e.row(recent.ID); deleted || purged {
		t.Fatal("second round touched recent.pdf")
	}
	// years later the signed contract's delivered file still stays
	e.retention(false, now.Add(3*365*24*time.Hour))
	if _, purged, _ := e.row(live.ID); purged || !e.hasObject(live) {
		t.Fatal("a signed contract's delivered file was purged")
	}
}

func mustGet(t *testing.T, e *deliveryEnv, v Viewer, id uuid.UUID) *ContractView {
	t.Helper()
	cv, err := e.cons.Get(context.Background(), &v, id)
	if err != nil {
		t.Fatal(err)
	}
	return cv
}

// Many pods: two rounds at once purge each file once (SKIP LOCKED), and neither fails.
func TestRetention_Concurrent_EachFileOnce(t *testing.T) {
	e := newDeliveryEnv(t)
	_, _, done, old, _, _, _ := e.closedContract()
	e.att.cfg.RetentionDryRun, e.att.cfg.PendingFileRetention, e.att.cfg.DeliveryRetention = false, 30*24*time.Hour, 365*24*time.Hour
	var mu sync.Mutex
	total := RetentionResult{}
	errs := race(4, func(int) error {
		r, err := e.att.Retention(context.Background(), time.Now().UTC())
		mu.Lock()
		total.Removed, total.Purged = total.Removed+r.Removed, total.Purged+r.Purged
		mu.Unlock()
		return err
	})
	if countNil(errs) != 4 {
		t.Fatalf("errors: %v", errs)
	}
	if deleted, _, _ := e.row(old.ID); !deleted {
		t.Fatal("old.pdf not removed")
	}
	if _, purged, _ := e.row(done.ID); !purged {
		t.Fatal("a.pdf not purged")
	}
	var marks int
	_ = e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.attachments WHERE id = ANY($1) AND (deleted_at IS NOT NULL OR object_purged_at IS NOT NULL)`,
		[]uuid.UUID{old.ID, done.ID}).Scan(&marks)
	if marks != 2 {
		t.Fatalf("%d of 2 files handled", marks)
	}
}

// C13: a round purging the file while it is being downloaded answers 410, never bytes or a 404.
func TestDeliveryFileContent_PurgedDuringDownload_410(t *testing.T) {
	e := newDeliveryEnv(t)
	c, id, done, _, _, _, _ := e.closedContract()
	var once sync.Once
	e.blob.onGet = func() {
		once.Do(func() { e.retention(false, time.Now().UTC()) })
	}
	if _, data, err := e.att.DeliveryFileContent(context.Background(), &c, id, 1, done.ID, "", ""); !errors.Is(err, ErrFileExpired) || data != nil {
		t.Fatalf("download racing the purge: %v (%d bytes)", err, len(data))
	}
}

func TestRetentionMigration_DownRefusedOncePurged(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	ctx := context.Background()
	for _, step := range []string{"up", "down", "up"} { // idempotent up; down while nothing was purged
		if err := runMigration(pool, 21, step); err != nil {
			t.Fatalf("0021 %s: %v", step, err)
		}
	}
	c := contractRows(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO job.attachments (id, job_id, uploaded_by, filename, size_bytes, content_hash, scan_status,
		storage_key, created_at, object_purged_at) VALUES (gen_random_uuid(), $1, gen_random_uuid(), 'a.pdf', 1, '\x00', 'clean', 'k', now(), now())`,
		c.JobID); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 21, "down"); err == nil {
		t.Fatal("0021 down with a purged file: allowed")
	}
}
