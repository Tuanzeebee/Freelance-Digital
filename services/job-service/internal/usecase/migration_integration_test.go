package usecase

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Migration 0005 against a database that holds P0 data (ADR-014 C1, C5; owner checklist 1).
// Each test gets an empty database on the TEST_DATABASE_URL server, runs the .up.sql files
// directly in order (what golang-migrate does, minus its version table) and drops it after.

// migratedDB returns a pool on a fresh database migrated up to and including version upTo.
func migratedDB(t *testing.T, upTo int) *pgxpool.Pool {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	name := "mig_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	if _, err := admin.Exec(ctx, `CREATE DATABASE `+name); err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(context.Background(), `DROP DATABASE IF EXISTS `+name+` WITH (FORCE)`)
	})
	for n := 1; n <= upTo; n++ {
		if err := runMigration(pool, n, "up"); err != nil {
			t.Fatalf("migration %d up: %v", n, err)
		}
	}
	// The current usecases write effort_days; 0015 only adds that column (IF NOT EXISTS), so an older
	// schema gets it too and its own up/down guards are tested unchanged.
	if upTo < 15 {
		if err := runMigration(pool, 15, "up"); err != nil {
			t.Fatalf("migration 15 up: %v", err)
		}
	}
	// Likewise CountStrikes reads job.strike_reviews (0019, idempotent, needs only 0001 and 0003).
	if upTo >= 3 && upTo < 19 {
		if err := runMigration(pool, 19, "up"); err != nil {
			t.Fatalf("migration 19 up: %v", err)
		}
	}
	// and attachmentColumns reads object_purged_at (0021, idempotent) on the 0018-0020 schemas
	if upTo >= 18 && upTo < 21 {
		if err := runMigration(pool, 21, "up"); err != nil {
			t.Fatalf("migration 21 up: %v", err)
		}
	}
	return pool
}

// runMigration executes one migration file. The simple protocol runs the whole file
// as one implicit transaction, so a RAISE in a guard rolls every statement back.
// migrateRest runs every up migration from n on, so the current usecases can run on a database that a
// test brought to an older version first.
func migrateRest(t *testing.T, pool *pgxpool.Pool, n int) {
	t.Helper()
	// every later migration in order; numbers may have gaps (there is no 0016)
	files, _ := filepath.Glob(filepath.Join("..", "..", "migrations", "*.up.sql"))
	for _, f := range files { // Glob sorts, and names start with a 4-digit number
		var m int
		if _, err := fmt.Sscanf(filepath.Base(f), "%04d_", &m); err != nil || m < n {
			continue
		}
		if err := runMigration(pool, m, "up"); err != nil {
			t.Fatalf("%04d up: %v", m, err)
		}
	}
}

func runMigration(pool *pgxpool.Pool, n int, dir string) error {
	files, err := filepath.Glob(filepath.Join("..", "..", "migrations", fmt.Sprintf("%04d_*.%s.sql", n, dir)))
	if err != nil || len(files) != 1 {
		return fmt.Errorf("migration %04d %s: found %v (%v)", n, dir, files, err)
	}
	sql, err := os.ReadFile(files[0])
	if err != nil {
		return err
	}
	_, err = pool.Exec(context.Background(), string(sql))
	return err
}

// legacyNDAJob writes an open nda-v1 job the way P0 stored it (schema 4), with extra
// terms holding CRLF line ends and non-ASCII text, and the hash P0 rendered at publish.
func legacyNDAJob(t *testing.T, pool *pgxpool.Pool) *entity.Job {
	t.Helper()
	now := time.Now().UTC().Truncate(time.Microsecond)
	j := &entity.Job{ID: uuid.New(), ClientID: uuid.New(), NDAPenaltyVND: 5_000_000, NDATemplate: ndaTemplateV1,
		NDAExtraTerms: "Không chia sẻ mã nguồn.\r\nGiữ kín tên khách hàng ✓"}
	_, hash, err := RenderNDA(j)
	if err != nil {
		t.Fatal(err)
	}
	j.NDAHash = hash
	if _, err := pool.Exec(context.Background(), `INSERT INTO job.jobs (id, client_id, status, title, created_at, updated_at,
			published_at, visibility, summary, nda_penalty_vnd, nda_extra_terms, nda_template, nda_hash)
		VALUES ($1,$2,'open','Legacy NDA job',$3,$3,$3,'nda','Ứng dụng giao hàng',$4,$5,$6,$7)`,
		j.ID, j.ClientID, now, j.NDAPenaltyVND, j.NDAExtraTerms, j.NDATemplate, j.NDAHash); err != nil {
		t.Fatal(err)
	}
	return j
}

func legacySign(t *testing.T, pool *pgxpool.Pool, j *entity.Job, account uuid.UUID) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `INSERT INTO job.nda_acceptances (job_id, account_id, nda_hash, accepted_at, ip, user_agent)
		VALUES ($1,$2,$3,now(),'203.0.113.7','p0-agent')`, j.ID, account, j.NDAHash); err != nil {
		t.Fatal(err)
	}
}

func TestMigration0005_LegacySigner_KeepsAccessAndMapsToVersion1(t *testing.T) {
	pool, ctx := migratedDB(t, 4), context.Background()
	j := legacyNDAJob(t, pool)
	f := freelancerViewer()
	legacySign(t, pool, j, f.AccountID)

	if err := runMigration(pool, 5, "up"); err != nil {
		t.Fatalf("0005 up: %v", err)
	}
	// the store reads the columns of the schema the code runs on (0014 added jobs.logo_id)
	migrateRest(t, pool, 6)
	store := repository.NewStore(pool)
	got, err := store.JobByID(ctx, j.ID)
	if err != nil {
		t.Fatal(err)
	}
	// the P0 text renders byte for byte from the migrated row, to the hash P0 stored
	_, hash, err := RenderNDA(got)
	if err != nil || string(hash) != string(j.NDAHash) || string(got.NDAHash) != string(j.NDAHash) {
		t.Fatalf("render after 0005 = %x (%v), stored %x, want %x", hash, err, got.NDAHash, j.NDAHash)
	}
	if got.NDAVersion != 1 || got.NDAMode != "" {
		t.Fatalf("version %d mode %q, want 1 and the P0 mode", got.NDAVersion, got.NDAMode)
	}
	v, err := store.NDAVersion(ctx, j.ID, 1)
	if err != nil {
		t.Fatal(err)
	}
	if string(v.Hash) != string(j.NDAHash) || v.Confirmation != "backfill_p0" || v.Template != ndaTemplateV1 ||
		v.ExtraTerms != j.NDAExtraTerms || v.PenaltyVND != j.NDAPenaltyVND || v.CreatedBy != j.ClientID {
		t.Fatalf("version 1 = %+v", v)
	}
	if ok, err := store.HasCurrentNDAAcceptance(ctx, j.ID, f.AccountID); err != nil || !ok {
		t.Fatalf("legacy signer current acceptance = %v, %v", ok, err)
	}
	if vs, err := store.SignedVersions(ctx, j.ID, f.AccountID); err != nil || len(vs) != 1 || vs[0] != 1 {
		t.Fatalf("signed versions = %v, %v; want [1]", vs, err)
	}
	// and the read gate still gives the signer the full job
	uc :=NewJobUsecase(store, JobSettings{JobsPerDay: 1000, StrikeLimit: 2, StrikeWindow: time.Hour, RescanAfter: time.Hour})
	jv, err := uc.Get(ctx, &f, j.ID)
	if err != nil || jv.Access != viewFull {
		t.Fatalf("Get by legacy signer = %v, %v; want full", jv, err)
	}
}

func TestMigration0005_Backfill_HashesEqualJobs(t *testing.T) {
	pool, ctx := migratedDB(t, 4), context.Background()
	var jobs []*entity.Job
	for range 3 {
		jobs = append(jobs, legacyNDAJob(t, pool))
	}
	if _, err := pool.Exec(ctx, `INSERT INTO job.jobs (id, client_id, status, created_at, updated_at, visibility)
		VALUES ($1,$2,'draft',now(),now(),'nda')`, uuid.New(), uuid.New()); err != nil {
		t.Fatal(err) // an unpublished nda draft: no hash, no version
	}
	if err := runMigration(pool, 5, "up"); err != nil {
		t.Fatal(err)
	}
	var mismatched, versions int
	if err := pool.QueryRow(ctx, `SELECT
			(SELECT count(*) FROM job.jobs j WHERE j.nda_hash IS NOT NULL AND NOT EXISTS (
				SELECT 1 FROM job.nda_versions v WHERE v.job_id = j.id AND v.version = 1 AND v.hash = j.nda_hash)),
			(SELECT count(*) FROM job.nda_versions)`).Scan(&mismatched, &versions); err != nil {
		t.Fatal(err)
	}
	if mismatched != 0 || versions != len(jobs) {
		t.Fatalf("mismatched %d, versions %d; want 0 and %d", mismatched, versions, len(jobs))
	}
}

// An acceptance that matches no published hash cannot exist under P0; if one did, 0005
// refuses instead of dropping it or failing later on the foreign key.
func TestMigration0005_OrphanAcceptance_Refused(t *testing.T) {
	pool := migratedDB(t, 4)
	j := legacyNDAJob(t, pool)
	orphan := *j
	orphan.NDAHash = make([]byte, 32)
	legacySign(t, pool, &orphan, uuid.New())
	err := runMigration(pool, 5, "up")
	if err == nil || !strings.Contains(err.Error(), "matches no published NDA") {
		t.Fatalf("0005 up = %v, want the orphan acceptance refusal", err)
	}
}

func TestMigration0005_Down_RefusesWithVersionsAbove1(t *testing.T) {
	pool, ctx := migratedDB(t, 4), context.Background()
	j := legacyNDAJob(t, pool)
	if err := runMigration(pool, 5, "up"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO job.nda_versions (job_id, version, mode, template, penalty_vnd, hash,
			created_by, confirmed_at, confirmation)
		VALUES ($1, 2, 'template', 'general-v2', 1000000, $2, $3, now(), 'explicit')`,
		j.ID, make([]byte, 32), j.ClientID); err != nil {
		t.Fatal(err)
	}
	err := runMigration(pool, 5, "down")
	if err == nil || !strings.Contains(err.Error(), "refusing to roll back 0005_nda_versions") {
		t.Fatalf("0005 down = %v, want the refusal", err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM job.nda_versions WHERE job_id = $1`, j.ID).Scan(&n); err != nil || n != 2 {
		t.Fatalf("versions after refused down = %d, %v; want both kept", n, err)
	}
}

// A database that only holds backfilled P0 versions rolls back to 4 and forward again.
func TestMigration0005_Down_OnlyBackfill_RoundTrips(t *testing.T) {
	pool := migratedDB(t, 4)
	j := legacyNDAJob(t, pool)
	legacySign(t, pool, j, uuid.New())
	for _, step := range []string{"up", "down", "up"} {
		if err := runMigration(pool, 5, step); err != nil {
			t.Fatalf("0005 %s: %v", step, err)
		}
	}
}

// 0006 only adds the outbox. Its down refuses while an event waits to be published: dropping
// the table would silently lose notifications that were promised in a committed transaction.
func TestMigration0006_DownWithPending_Refuses(t *testing.T) {
	pool, ctx := migratedDB(t, 6), context.Background()
	for _, key := range []string{"job.closed", "job.proposal_submitted"} {
		if _, err := pool.Exec(ctx, `INSERT INTO job.outbox (exchange, routing_key, payload) VALUES ('fdasmart.events', $1, '{}')`, key); err != nil {
			t.Fatal(err)
		}
	}
	// the first row is out; the second still waits, which is enough to refuse
	if _, err := pool.Exec(ctx, `UPDATE job.outbox SET published_at = now() WHERE routing_key = 'job.closed'`); err != nil {
		t.Fatal(err)
	}
	err := runMigration(pool, 6, "down")
	if err == nil || !strings.Contains(err.Error(), "refusing to roll back 0006_outbox") {
		t.Fatalf("0006 down = %v, want the refusal", err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM job.outbox`).Scan(&n); err != nil || n != 2 {
		t.Fatalf("outbox rows after refused down = %d, %v; want both kept", n, err)
	}
}

func TestMigration0006_Down_AllPublished_RoundTrips(t *testing.T) {
	pool, ctx := migratedDB(t, 6), context.Background()
	if _, err := pool.Exec(ctx, `INSERT INTO job.outbox (exchange, routing_key, payload, published_at)
		VALUES ('fdasmart.events', 'job.closed', '{}', now())`); err != nil {
		t.Fatal(err)
	}
	for _, step := range []string{"down", "up"} {
		if err := runMigration(pool, 6, step); err != nil {
			t.Fatalf("0006 %s: %v", step, err)
		}
	}
}

// 0007 adds the client-side proposal status and the invitations table (spec 2026-10-20-dot1 §3).
// Both are derived workflow state, not evidence, so its down simply drops them.
func TestMigration0007_UpDown(t *testing.T) {
	pool, ctx := migratedDB(t, 7), context.Background()
	var status string
	if err := pool.QueryRow(ctx, `SELECT column_default FROM information_schema.columns
		WHERE table_schema = 'job' AND table_name = 'proposals' AND column_name = 'client_status'`).Scan(&status); err != nil ||
		!strings.Contains(status, "new") {
		t.Fatalf("client_status default = %q, %v; want 'new'", status, err)
	}
	for _, step := range []string{"down", "up"} {
		if err := runMigration(pool, 7, step); err != nil {
			t.Fatalf("0007 %s: %v", step, err)
		}
	}
	if err := runMigration(pool, 7, "down"); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM information_schema.tables
		WHERE table_schema = 'job' AND table_name = 'invitations'`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("invitations tables after down = %d, %v; want 0", n, err)
	}
}

// 0008 adds the append-only job revisions and the reconfirmation columns (spec 2026-10-20-dot1 §3). A revision is
// what the applicants were told, so its down refuses while any exists, like 0006 with unpublished events.
func TestMigration0008_UpDown(t *testing.T) {
	pool, ctx := migratedDB(t, 8), context.Background()
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns WHERE table_schema = 'job'
		AND table_name = 'proposals' AND column_name IN ('reconfirm_revision', 'reconfirmed_at')`).Scan(&n); err != nil || n != 2 {
		t.Fatalf("reconfirm columns = %d, %v; want 2", n, err)
	}
	for _, step := range []string{"down", "up"} {
		if err := runMigration(pool, 8, step); err != nil {
			t.Fatalf("0008 %s: %v", step, err)
		}
	}
	j := legacyNDAJob(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO job.job_revisions (job_id, revision, changed, important, created_by, created_at)
		VALUES ($1, 1, '{"title": ["a", "b"]}', false, $2, now())`, j.ID, j.ClientID); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 8, "down"); err == nil || !strings.Contains(err.Error(), "refusing to roll back 0008") {
		t.Fatalf("0008 down = %v, want the refusal", err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM job.job_revisions`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("revisions after the refused down = %d, %v; want 1", n, err)
	}
}
