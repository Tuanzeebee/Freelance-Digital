package repository

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"os"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Integration tests run against a real, migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/repository/
//
// Skipped without it. Every test uses fresh random ids, so they share a DB.

func newStore(t *testing.T) *Store {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return NewStore(pool)
}

// usec is "now" at the precision timestamptz stores, so round-trips compare exactly.
func usec() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }

func hashOf(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }

func insertJob(t *testing.T, s *Store, j *entity.Job) *entity.Job {
	t.Helper()
	j.ID, j.ClientID = uuid.New(), uuid.New()
	j.Status, j.Title = "draft", "Brief "+j.ID.String()
	if j.Visibility == "" {
		j.Visibility = "public" // the store writes Visibility as given; the usecase tidies "" to public
	}
	j.CreatedAt = usec()
	j.UpdatedAt = j.CreatedAt
	if err := s.InTx(context.Background(), func(tx *Tx) error { return tx.InsertJob(context.Background(), j) }); err != nil {
		t.Fatal(err)
	}
	return j
}

// addVersion publishes a version of the job's NDA whose text hashes to hash, so an
// acceptance of it satisfies the foreign key of 0005 (an acceptance is always of a version).
func addVersion(t *testing.T, s *Store, jobID uuid.UUID, hash []byte) {
	t.Helper()
	if _, err := s.pool.Exec(context.Background(), `INSERT INTO job.nda_versions
		(job_id, version, mode, template, hash, created_by, confirmed_at, confirmation)
		SELECT $1, coalesce(max(version), 0) + 1, 'template', 'nda-v1', $2, gen_random_uuid(), now(), 'explicit'
		FROM job.nda_versions WHERE job_id = $1
		ON CONFLICT (job_id, hash) DO NOTHING`, jobID, hash); err != nil {
		t.Fatalf("addVersion: %v", err)
	}
}

func TestStore_NDAAcceptance_InsertTwice_KeepsFirstAcceptedAt(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct, hash := uuid.New(), hashOf("nda-v1 text")
	addVersion(t, s, j.ID, hash)
	first := usec()

	a1, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: hash,
		AcceptedAt: first, IP: "203.0.113.7", UserAgent: "test-agent"})
	if err != nil {
		t.Fatal(err)
	}
	a2, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: hash,
		AcceptedAt: first.Add(time.Hour), IP: "198.51.100.1", UserAgent: "other-agent"})
	if err != nil {
		t.Fatal(err)
	}
	if !a1.AcceptedAt.Equal(first) || !a2.AcceptedAt.Equal(first) {
		t.Fatalf("accepted_at = %v then %v, want both %v", a1.AcceptedAt, a2.AcceptedAt, first)
	}
	if a2.IP != "203.0.113.7" || a2.UserAgent != "test-agent" {
		t.Fatalf("second call returned ip=%q ua=%q, want the first acceptance's", a2.IP, a2.UserAgent)
	}

	for _, c := range []struct {
		name string
		acct uuid.UUID
		hash []byte
		want bool
	}{
		{"same hash", acct, hash, true},
		{"other hash", acct, hashOf("edited text"), false},
		{"other account", uuid.New(), hash, false},
	} {
		got, err := s.HasNDAAcceptance(ctx, j.ID, c.acct, c.hash)
		if err != nil || got != c.want {
			t.Errorf("HasNDAAcceptance(%s) = %v, %v; want %v", c.name, got, err, c.want)
		}
	}
}

func TestStore_AppendOnly_UpdateOrDelete_Rejected(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct := uuid.New()
	addVersion(t, s, j.ID, hashOf("x"))
	if _, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: hashOf("x"), AcceptedAt: usec()}); err != nil {
		t.Fatal(err)
	}
	if err := s.LogAccess(ctx, &entity.AccessEntry{ID: uuid.New(), JobID: j.ID, AccountID: acct, Action: "view_details", At: usec()}, 0); err != nil {
		t.Fatal(err)
	}

	for _, q := range []string{
		`UPDATE job.nda_acceptances SET user_agent = 'x' WHERE job_id = $1`,
		`DELETE FROM job.nda_acceptances WHERE job_id = $1`,
		`UPDATE job.access_log SET action = 'download' WHERE job_id = $1`,
		`DELETE FROM job.access_log WHERE job_id = $1`,
	} {
		_, err := s.pool.Exec(ctx, q, j.ID)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "55000" {
			t.Errorf("%s: err = %v, want SQLSTATE 55000", q, err)
		}
	}
}

func TestStore_LogAccess_DedupeWindow_OneRowPerHour(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct, t0 := uuid.New(), usec()
	log := func(account uuid.UUID, action string, at time.Time, dedupe time.Duration) {
		t.Helper()
		if err := s.LogAccess(ctx, &entity.AccessEntry{ID: uuid.New(), JobID: j.ID, AccountID: account, Action: action, At: at}, dedupe); err != nil {
			t.Fatal(err)
		}
	}
	count := func(action string) (n int) {
		t.Helper()
		if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM job.access_log WHERE job_id = $1 AND action = $2`, j.ID, action).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}

	log(acct, "view_details", t0, time.Hour)
	log(acct, "view_details", t0.Add(59*time.Minute), time.Hour)
	if n := count("view_details"); n != 1 {
		t.Fatalf("rows after t0 and t0+59m = %d, want 1", n)
	}
	log(acct, "view_details", t0.Add(61*time.Minute), time.Hour)
	if n := count("view_details"); n != 2 {
		t.Fatalf("rows after t0+61m = %d, want 2", n)
	}
	log(uuid.New(), "view_details", t0.Add(62*time.Minute), time.Hour) // another viewer has their own window
	if n := count("view_details"); n != 3 {
		t.Fatalf("rows after a second viewer = %d, want 3", n)
	}
	log(acct, "download", t0, 0)
	log(acct, "download", t0, 0)
	if n := count("download"); n != 2 {
		t.Fatalf("download rows with dedupe 0 = %d, want 2", n)
	}
}

func TestStore_AccessLog_NewestFirstKeyset_NoGaps(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct, t0 := uuid.New(), usec()

	// An attachment to prove attachment_id round-trips.
	attID := uuid.New()
	if _, err := s.pool.Exec(ctx, `INSERT INTO job.attachments (id, job_id, uploaded_by, filename, size_bytes, content_hash,
		scan_status, storage_key, created_at) VALUES ($1,$2,$3,'a.png',1,$4,'clean','k',now())`,
		attID, j.ID, acct, hashOf("a")); err != nil {
		t.Fatal(err)
	}

	// Five rows, two sharing a timestamp so the id tiebreak matters.
	var want []entity.AccessEntry
	for i, at := range []time.Time{t0, t0.Add(time.Minute), t0.Add(time.Minute), t0.Add(2 * time.Minute), t0.Add(3 * time.Minute)} {
		e := entity.AccessEntry{ID: uuid.New(), JobID: j.ID, AccountID: acct, Action: "download", At: at, IP: "203.0.113.9"}
		if i == 0 {
			e.AttachmentID = &attID
		}
		if err := s.LogAccess(ctx, &e, 0); err != nil {
			t.Fatal(err)
		}
		want = append(want, e)
	}
	sort.Slice(want, func(a, b int) bool {
		if !want[a].At.Equal(want[b].At) {
			return want[a].At.After(want[b].At)
		}
		return bytes.Compare(want[a].ID[:], want[b].ID[:]) > 0
	})

	var got []entity.AccessEntry
	var sizes []int
	var cur *Cursor
	for {
		page, err := s.AccessLog(ctx, j.ID, "", cur, 2)
		if err != nil {
			t.Fatal(err)
		}
		if len(page) == 0 {
			break
		}
		sizes = append(sizes, len(page))
		got = append(got, page...)
		cur = &Cursor{At: page[len(page)-1].At, ID: page[len(page)-1].ID}
	}

	if len(sizes) != 3 || sizes[0] != 2 || sizes[1] != 2 || sizes[2] != 1 {
		t.Fatalf("page sizes = %v, want [2 2 1]", sizes)
	}
	for i := range want {
		if got[i].ID != want[i].ID || !got[i].At.Equal(want[i].At) {
			t.Fatalf("row %d = %s @ %v, want %s @ %v", i, got[i].ID, got[i].At, want[i].ID, want[i].At)
		}
		if (got[i].AttachmentID == nil) != (want[i].AttachmentID == nil) || got[i].Action != "download" || got[i].IP != "203.0.113.9" {
			t.Fatalf("row %d = %+v, want attachment %v, action download, ip 203.0.113.9", i, got[i], want[i].AttachmentID)
		}
	}
}

func TestStore_SaveJob_NDAColumns_RoundTrip(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	hash := hashOf("rendered nda")
	nda := insertJob(t, s, &entity.Job{Visibility: "nda", Summary: "Landing page for a coffee brand", NDAPenaltyVND: 5_000_000,
		NDAExtraTerms: "No screenshots.", NDATemplate: "nda-v1", NDAHash: hash})
	pub := insertJob(t, s, &entity.Job{})

	got, err := s.JobByID(ctx, nda.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Visibility != "nda" || got.Summary != "Landing page for a coffee brand" || got.NDAPenaltyVND != 5_000_000 ||
		got.NDAExtraTerms != "No screenshots." || got.NDATemplate != "nda-v1" || !bytes.Equal(got.NDAHash, hash) {
		t.Fatalf("nda job = %+v", got)
	}

	got, err = s.JobByID(ctx, pub.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Visibility != "public" || got.Summary != "" || got.NDAPenaltyVND != 0 || got.NDAExtraTerms != "" ||
		got.NDATemplate != "" || got.NDAHash != nil {
		t.Fatalf("public job = %+v, want visibility public and every NDA field empty", got)
	}

	// SaveJob writes the new fields too, and 0 / "" / nil go back to NULL.
	err = s.InTx(ctx, func(tx *Tx) error {
		j, err := tx.LockJob(ctx, pub.ID)
		if err != nil {
			return err
		}
		j.Visibility, j.NDAPenaltyVND, j.NDATemplate, j.NDAHash = "nda", 7_000_000, "nda-v1", hash
		if err := tx.SaveJob(ctx, j); err != nil {
			return err
		}
		j.NDAPenaltyVND, j.NDATemplate, j.NDAHash = 0, "", nil
		j.Summary, j.NDAExtraTerms = "Edited summary", "Edited terms."
		return tx.SaveJob(ctx, j)
	})
	if err != nil {
		t.Fatal(err)
	}
	if got, err = s.JobByID(ctx, pub.ID); err != nil || got.Visibility != "nda" || got.NDAPenaltyVND != 0 || got.NDATemplate != "" || got.NDAHash != nil ||
		got.Summary != "Edited summary" || got.NDAExtraTerms != "Edited terms." {
		t.Fatalf("after SaveJob = %+v, %v", got, err)
	}
}

func TestStore_EffortDays_RoundTrip(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{EffortDays: 12})
	if got, err := s.JobByID(ctx, j.ID); err != nil || got.EffortDays != 12 {
		t.Fatalf("after insert = %+v, %v", got, err)
	}
	for _, want := range []int{5, 0} { // 0 goes back to NULL
		err := s.InTx(ctx, func(tx *Tx) error {
			l, err := tx.LockJob(ctx, j.ID)
			if err != nil {
				return err
			}
			l.EffortDays = want
			return tx.SaveJob(ctx, l)
		})
		if got, gerr := s.JobByID(ctx, j.ID); err != nil || gerr != nil || got.EffortDays != want {
			t.Fatalf("after save %d = %+v, %v %v", want, got, err, gerr)
		}
	}
}

func TestStore_InsertJob_BadNDAValues_RejectedByCheck(t *testing.T) {
	s := newStore(t)
	for name, j := range map[string]entity.Job{
		"visibility":    {Visibility: "secret"},
		"summary":       {Summary: strings.Repeat("a", 301)},
		"extra terms":   {NDAExtraTerms: strings.Repeat("a", 2001)},
		"penalty sign":  {NDAPenaltyVND: -1},
		"penalty limit": {NDAPenaltyVND: 2_000_000_001},
		"hash length":   {NDAHash: make([]byte, 31)},
	} {
		j.ID, j.ClientID, j.Status, j.CreatedAt, j.UpdatedAt = uuid.New(), uuid.New(), "draft", usec(), usec()
		if j.Visibility == "" {
			j.Visibility = "public" // so the CHECK under test is the one that fires, not the visibility one
		}
		err := s.InTx(context.Background(), func(tx *Tx) error { return tx.InsertJob(context.Background(), &j) })
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "23514" {
			t.Errorf("%s: err = %v, want a CHECK violation (23514)", name, err)
		}
	}
}

func TestTx_HasNDAAcceptance_MatchesStore(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct, hash := uuid.New(), hashOf("nda-v1 text")
	addVersion(t, s, j.ID, hash)
	if _, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: hash, AcceptedAt: usec()}); err != nil {
		t.Fatal(err)
	}
	err := s.InTx(ctx, func(tx *Tx) error {
		for name, tc := range map[string]struct {
			account uuid.UUID
			hash    []byte
			want    bool
		}{"signed": {acct, hash, true}, "older text": {acct, hashOf("older"), false}, "other account": {uuid.New(), hash, false}, "no hash": {acct, nil, false}} {
			if got, err := tx.HasNDAAcceptance(ctx, j.ID, tc.account, tc.hash); err != nil || got != tc.want {
				t.Errorf("%s: %v, %v, want %v", name, got, err, tc.want)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// A row-level trigger does not fire on TRUNCATE, so 0004 adds statement-level ones.
// Each attempt runs in a transaction that is rolled back, so a missing trigger
// cannot empty the table.
func TestStore_AppendOnly_Truncate_Rejected(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	for _, table := range []string{"job.nda_acceptances", "job.access_log"} {
		tx, err := s.pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		_, err = tx.Exec(ctx, `TRUNCATE `+table)
		_ = tx.Rollback(ctx)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "55000" {
			t.Errorf("TRUNCATE %s: err = %v, want SQLSTATE 55000", table, err)
		}
	}
}

// Two identical accepts racing: the second waits for the first's uncommitted insert,
// then ON CONFLICT does nothing and the first row is committed after the second
// statement's snapshot began. It must still get the first row back, not "no rows".
func TestStore_NDAAcceptance_ConcurrentSame_SecondGetsFirstRow(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct, hash, first := uuid.New(), hashOf("nda-v1 text"), usec()
	addVersion(t, s, j.ID, hash)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO job.nda_acceptances (job_id, account_id, nda_hash, accepted_at, ip, user_agent)
		VALUES ($1,$2,$3,$4,'203.0.113.7','first')`, j.ID, acct, hash, first); err != nil {
		t.Fatal(err)
	}

	type result struct {
		a   *entity.NDAAcceptance
		err error
	}
	done := make(chan result, 1)
	go func() {
		a, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: hash,
			AcceptedAt: first.Add(time.Hour), IP: "198.51.100.1", UserAgent: "second"})
		done <- result{a, err}
	}()
	time.Sleep(300 * time.Millisecond) // long enough for the second insert to block on the first's row
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	r := <-done
	if r.err != nil {
		t.Fatalf("second InsertNDAAcceptance = %v, want the first row", r.err)
	}
	if !r.a.AcceptedAt.Equal(first) || r.a.UserAgent != "first" || r.a.IP != "203.0.113.7" {
		t.Fatalf("second call returned %+v, want the first acceptance", r.a)
	}
}
