package repository

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

func newVersion(j *entity.Job, n int, hash []byte) *entity.NDAVersion {
	return &entity.NDAVersion{JobID: j.ID, Version: n, Mode: "template", Template: "general-v2", PenaltyVND: 1_000_000,
		Articles: []entity.NDAArticle{{Title: "Phạm vi", Body: "Mọi tài liệu của job."}}, Hash: hash,
		CreatedBy: j.ClientID, ConfirmedAt: usec(), ConfirmedIP: "203.0.113.9", ConfirmedUA: "ua", Confirmation: "explicit"}
}

func insertVersion(t *testing.T, s *Store, v *entity.NDAVersion) error {
	t.Helper()
	return s.InTx(context.Background(), func(tx *Tx) error { return tx.InsertNDAVersion(context.Background(), v) })
}

// C1: one account can hold one acceptance per version of the same job, each bound to its hash.
func TestAcceptance_TwoVersions_TwoRowsSameAccount(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	acct := uuid.New()
	for n, text := range []string{"v1 text", "v2 text"} {
		if err := insertVersion(t, s, newVersion(j, n+1, hashOf(text))); err != nil {
			t.Fatal(err)
		}
		if _, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: hashOf(text), AcceptedAt: usec()}); err != nil {
			t.Fatal(err)
		}
	}
	got, err := s.SignedVersions(ctx, j.ID, acct)
	if err != nil || len(got) != 2 || got[0] != 1 || got[1] != 2 {
		t.Fatalf("SignedVersions = %v, %v; want [1 2]", got, err)
	}
	v, err := s.NDAVersion(ctx, j.ID, 1)
	if err != nil || v.ConfirmedIP != "203.0.113.9" || v.Articles[0].Title != "Phạm vi" || v.Confirmation != "explicit" {
		t.Fatalf("NDAVersion(1) = %+v, %v", v, err)
	}
}

func TestAcceptance_HashWithoutVersion_RejectedByFK(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	_, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: uuid.New(), NDAHash: hashOf("never published"), AcceptedAt: usec()})
	var pg *pgconn.PgError
	if !errors.As(err, &pg) || pg.Code != "23503" || pg.ConstraintName != "nda_acceptances_version_fk" {
		t.Fatalf("err = %v, want the version foreign key (23503)", err)
	}
}

func TestNDAVersions_AppendOnly_UpdateDeleteTruncate55000(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	if err := insertVersion(t, s, newVersion(j, 1, hashOf("frozen"))); err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []string{
		`UPDATE job.nda_versions SET penalty_vnd = 2 WHERE job_id = $1`,
		`DELETE FROM job.nda_versions WHERE job_id = $1`,
		`TRUNCATE job.nda_versions CASCADE`, // CASCADE gets past the foreign key check to the trigger
	} {
		tx, err := s.pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if stmt[0] == 'T' {
			_, err = tx.Exec(ctx, stmt)
		} else {
			_, err = tx.Exec(ctx, stmt, j.ID)
		}
		_ = tx.Rollback(ctx)
		var pg *pgconn.PgError
		if !errors.As(err, &pg) || pg.Code != "55000" {
			t.Errorf("%s: err = %v, want 55000", stmt, err)
		}
	}
}

func TestInsertNDAVersion_DuplicateVersionOrHash_Taken(t *testing.T) {
	s := newStore(t)
	j := insertJob(t, s, &entity.Job{})
	if err := insertVersion(t, s, newVersion(j, 1, hashOf("a"))); err != nil {
		t.Fatal(err)
	}
	for name, v := range map[string]*entity.NDAVersion{
		"same number": newVersion(j, 1, hashOf("b")),
		"same hash":   newVersion(j, 2, hashOf("a")),
	} {
		if err := insertVersion(t, s, v); !errors.Is(err, ErrNDAVersionTaken) {
			t.Errorf("%s: err = %v, want ErrNDAVersionTaken", name, err)
		}
	}
}

// C3: the check reads the job's hash in the same statement, so moving the job to a new
// version makes an old acceptance stop counting without anyone re-reading the job.
func TestHasCurrentNDAAcceptance_ComparesInSQL(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	v1, v2 := hashOf("current v1"), hashOf("current v2")
	j := insertJob(t, s, &entity.Job{Visibility: "nda", NDAHash: v1})
	acct := uuid.New()
	for n, h := range [][]byte{v1, v2} {
		if err := insertVersion(t, s, newVersion(j, n+1, h)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: acct, NDAHash: v1, AcceptedAt: usec()}); err != nil {
		t.Fatal(err)
	}
	check := func(want bool) {
		t.Helper()
		if ok, err := s.HasCurrentNDAAcceptance(ctx, j.ID, acct); err != nil || ok != want {
			t.Fatalf("Store = %v, %v; want %v", ok, err, want)
		}
		if err := s.InTx(ctx, func(tx *Tx) error {
			ok, err := tx.HasCurrentNDAAcceptance(ctx, j.ID, acct)
			if err == nil && ok != want {
				t.Errorf("Tx = %v; want %v", ok, want)
			}
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	check(true)
	if _, err := s.pool.Exec(ctx, `UPDATE job.jobs SET nda_hash = $2 WHERE id = $1`, j.ID, v2); err != nil {
		t.Fatal(err)
	}
	check(false)
	got, err := s.JobByID(ctx, j.ID)
	if err != nil || got.NDAVersion != 2 {
		t.Fatalf("JobByID version = %v, %v; want 2", got, err)
	}
}

// The NDA file is not part of the brief: it is neither listed nor counted toward the file limit.
func TestAttachments_NDAPurpose_NotListedNotCounted(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	for _, purpose := range []string{"brief", "nda", ""} {
		a := &entity.Attachment{ID: uuid.New(), JobID: j.ID, UploadedBy: j.ClientID, Filename: purpose + ".pdf", SizeBytes: 1,
			ContentHash: hashOf(purpose), ScanStatus: "clean", StorageKey: uuid.NewString(), CreatedAt: usec(), Purpose: purpose}
		if err := s.InTx(ctx, func(tx *Tx) error { return tx.InsertAttachment(ctx, a) }); err != nil {
			t.Fatal(err)
		}
	}
	listed, err := s.AttachmentsFor(ctx, []uuid.UUID{j.ID}, false)
	if err != nil || len(listed[j.ID]) != 2 {
		t.Fatalf("listed = %v, %v; want the two brief files", listed[j.ID], err)
	}
	for _, a := range listed[j.ID] {
		if a.Purpose != "brief" {
			t.Errorf("listed %q with purpose %q", a.Filename, a.Purpose)
		}
	}
	if err := s.InTx(ctx, func(tx *Tx) error {
		n, err := tx.CountAttachments(ctx, j.ID)
		if err == nil && n != 2 {
			t.Errorf("CountAttachments = %d, want 2", n)
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}
}

func TestAccessLog_DownloadNDAAction_Allowed(t *testing.T) {
	s, ctx := newStore(t), context.Background()
	j := insertJob(t, s, &entity.Job{})
	if err := s.LogAccess(ctx, &entity.AccessEntry{ID: uuid.New(), JobID: j.ID, AccountID: uuid.New(), Action: "download_nda",
		ContentHash: hashOf("pdf"), At: usec()}, 0); err != nil {
		t.Fatal(err)
	}
}
