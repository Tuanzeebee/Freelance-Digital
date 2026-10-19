package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// sign records that account accepted the NDA text with this hash. A hash that
// differs from the job's NDAHash is an acceptance of an older text; it gets a version
// row first, because an acceptance is always of a published version (0005).
func (e *env) sign(jobID, account uuid.UUID, hash []byte) {
	e.t.Helper()
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO job.nda_versions
		(job_id, version, mode, template, hash, created_by, confirmed_at, confirmation)
		SELECT $1, coalesce(max(version), 0) + 1, 'template', 'nda-v1', $2, gen_random_uuid(), now(), 'explicit'
		FROM job.nda_versions WHERE job_id = $1
		ON CONFLICT (job_id, hash) DO NOTHING`, jobID, hash); err != nil {
		e.t.Fatalf("version for sign: %v", err)
	}
	_, err := repository.NewStore(e.pool).InsertNDAAcceptance(context.Background(),
		&entity.NDAAcceptance{JobID: jobID, AccountID: account, NDAHash: hash, AcceptedAt: time.Now().UTC(), UserAgent: "test"})
	if err != nil {
		e.t.Fatalf("InsertNDAAcceptance: %v", err)
	}
}

// signed makes a fresh freelancer who accepted the current NDA of the job.
func (e *env) signed(jobID uuid.UUID) Viewer {
	e.t.Helper()
	f := freelancerViewer()
	e.sign(jobID, f.AccountID, e.stored(jobID).NDAHash)
	return f
}

// stored reads the job row, bypassing every usecase gate.
func (e *env) stored(jobID uuid.UUID) *entity.Job {
	e.t.Helper()
	j, err := repository.NewStore(e.pool).JobByID(context.Background(), jobID)
	if err != nil {
		e.t.Fatalf("JobByID: %v", err)
	}
	return j
}

// oldNDA is the hash of some earlier NDA text, never equal to a job's current one.
func oldNDA() []byte { h := sha256.Sum256([]byte("an older nda text")); return h[:] }

func TestReadAccess_VisibilityViewerMatrix_ExpectedLevel(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	store := repository.NewStore(e.pool)
	// columns: public, anonymous (same as public in P0, decision Q9), nda
	want := map[string][3]Access{
		"guest":     {AccessFull, AccessFull, AccessSummary},
		"logged in": {AccessFull, AccessFull, AccessSummary},
		"signed":    {AccessFull, AccessFull, AccessFull},
		"old nda":   {AccessFull, AccessFull, AccessSummary},
		"owner":     {AccessOwner, AccessOwner, AccessOwner},
		"moderator": {AccessFull, AccessFull, AccessFull},
	}
	for col, vis := range []string{"public", "anonymous", "nda"} {
		owner := clientViewer()
		in := validInput(tagOf())
		if vis == "nda" {
			in = ndaInput(tagOf())
		}
		in.Visibility = vis
		id := e.open(owner, in)
		j := e.stored(id)

		hash := j.NDAHash
		if hash == nil { // public jobs carry no hash; the row only has to be a valid one
			hash = oldNDA()
		}
		signer, stale := freelancerViewer(), freelancerViewer()
		e.sign(id, signer.AccountID, hash)
		e.sign(id, stale.AccountID, oldNDA())
		viewers := map[string]*Viewer{
			"guest": nil, "logged in": ptr(freelancerViewer()), "signed": &signer, "old nda": &stale,
			"owner": &owner, "moderator": ptr(modViewer()),
		}
		for name, v := range viewers {
			got, err := readAccess(ctx, store, j, v)
			if err != nil {
				t.Fatalf("%s/%s: %v", vis, name, err)
			}
			if got != want[name][col] {
				t.Errorf("%s job, %s: access = %d, want %d", vis, name, got, want[name][col])
			}
		}
	}
}

func TestReadAccess_DraftOrClosed_NoneForStrangers(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	store := repository.NewStore(e.pool)
	owner := clientViewer()
	closed := e.open(owner, ndaInput(tagOf()))
	if _, err := e.jobs.Close(ctx, owner, closed, "hired"); err != nil {
		t.Fatal(err)
	}
	closedSigned := e.signed(closed)
	closedPublic := e.open(owner, validInput(tagOf()))
	if _, err := e.jobs.Close(ctx, owner, closedPublic, "hired"); err != nil {
		t.Fatal(err)
	}
	draft := e.draft(owner, ndaInput(tagOf()))
	draftSigned := freelancerViewer()
	e.sign(draft, draftSigned.AccountID, oldNDA()) // a draft has no hash; nobody can really have signed it
	draftPublic := e.draft(owner, validInput(tagOf()))

	cases := []struct {
		name   string
		job    uuid.UUID
		signer *Viewer
	}{
		{"closed nda", closed, &closedSigned},
		{"closed public", closedPublic, nil},
		{"draft nda", draft, &draftSigned},
		{"draft public", draftPublic, nil},
	}
	for _, c := range cases {
		j := e.stored(c.job)
		strangers := map[string]*Viewer{"guest": nil, "logged in": ptr(freelancerViewer())}
		if c.signer != nil {
			strangers["signed"] = c.signer
		}
		for name, v := range strangers {
			if got, err := readAccess(ctx, store, j, v); err != nil || got != AccessNone {
				t.Errorf("%s, %s: access = %d, %v; want AccessNone", c.name, name, got, err)
			}
		}
		if got, err := readAccess(ctx, store, j, &owner); err != nil || got != AccessOwner {
			t.Errorf("%s, owner: access = %d, %v; want AccessOwner", c.name, got, err)
		}
		if got, err := readAccess(ctx, store, j, ptr(modViewer())); err != nil || got != AccessFull {
			t.Errorf("%s, moderator: access = %d, %v; want AccessFull", c.name, got, err)
		}
	}
}

// ndaJobWithFile is an open nda job with a figma link and one clean file.
func (e *env) ndaJobWithFile(owner Viewer) (uuid.UUID, JobInput) {
	e.t.Helper()
	in := ndaInput(tagOf())
	in.FigmaURL = "https://www.figma.com/design/AbCdEfGhIjKlMn"
	id := e.open(owner, in)
	e.attach(id, owner.AccountID, "clean", "", time.Now().UTC(), false)
	return id, in
}

func TestJob_Get_NDAUnsigned_SummaryOnly(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id, in := e.ndaJobWithFile(c)
	stale := freelancerViewer()
	e.sign(id, stale.AccountID, oldNDA())
	before := e.stored(id)

	for name, v := range map[string]*Viewer{"guest": nil, "freelancer": ptr(freelancerViewer()), "old nda": &stale} {
		got, err := e.jobs.Get(ctx, v, id)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		j := got.Job
		if got.Access != "summary" {
			t.Errorf("%s: access = %q, want summary", name, got.Access)
		}
		if j.Description != "" || j.TargetAudience != "" || j.FigmaURL != "" || len(j.Deliverables) != 0 || len(got.Attachments) != 0 {
			t.Errorf("%s: confidential fields leaked: %+v attachments=%v", name, j, got.Attachments)
		}
		if got.Attachments == nil || j.Deliverables == nil {
			t.Errorf("%s: want empty lists, not null", name)
		}
		if j.Title != in.Title || j.Summary != in.Summary || j.BudgetMinVND != in.BudgetMinVND ||
			j.Deadline != in.Deadline || len(j.Skills) != len(in.Skills) || j.Skills[0] != in.Skills[0] {
			t.Errorf("%s: public part changed: %+v", name, j)
		}
	}
	if after := e.stored(id); after.Description != before.Description || len(after.Deliverables) != len(before.Deliverables) {
		t.Fatal("redaction must work on a copy, never the stored job")
	}
}

func TestJob_Get_NDASigned_FullWithCleanFiles(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id, in := e.ndaJobWithFile(c)
	now := time.Now().UTC()
	e.attach(id, c.AccountID, "pending", "", now, false)
	e.attach(id, c.AccountID, "rejected", "infected", now, false)
	e.attach(id, c.AccountID, "clean", "", now, true)
	f := e.signed(id)

	got, err := e.jobs.Get(ctx, &f, id)
	if err != nil {
		t.Fatal(err)
	}
	if got.Access != "full" || got.Job.Description != in.Description || got.Job.FigmaURL == "" || len(got.Job.Deliverables) != len(in.Deliverables) {
		t.Fatalf("signed view = access %q, %+v", got.Access, got.Job)
	}
	if len(got.Attachments) != 1 || got.Attachments[0].ScanStatus != "clean" {
		t.Fatalf("signed freelancer sees %+v, want exactly the one clean file", got.Attachments)
	}
	owner, err := e.jobs.Get(ctx, &c, id)
	if err != nil || owner.Access != "full" || len(owner.Attachments) != 3 {
		t.Fatalf("owner view = %q, %d files, %v; want full and every live file", owner.Access, len(owner.Attachments), err)
	}
}

func TestJob_ListOpen_NDAJob_SummaryEvenWhenSigned(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, tag := clientViewer(), tagOf()
	pubIn, ndaIn := validInput(tag), ndaInput(tag)
	pub, nda := e.open(c, pubIn), e.open(c, ndaIn)
	e.attach(pub, c.AccountID, "clean", "", time.Now().UTC(), false)
	e.attach(nda, c.AccountID, "clean", "", time.Now().UTC(), false)
	e.signed(nda) // Q6: a signature does not change the list

	page, err := e.jobs.ListOpen(ctx, OpenFilter{Skills: []string{tag}})
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 2 {
		t.Fatalf("list has %d items, want the public and the nda job", len(page.Items))
	}
	for _, it := range page.Items {
		switch it.Job.ID {
		case pub:
			if it.Access != "full" || it.Job.Description != pubIn.Description || len(it.Attachments) != 1 {
				t.Errorf("public item = access %q, %+v", it.Access, it)
			}
		case nda:
			if it.Access != "summary" || it.Job.Description != "" || len(it.Attachments) != 0 || it.Job.Summary != ndaIn.Summary || it.Job.Title != ndaIn.Title {
				t.Errorf("nda item = access %q, %+v", it.Access, it.Job)
			}
		default:
			t.Errorf("unexpected job %s", it.Job.ID)
		}
	}
}

// ndaJobWithUpload is an open nda job whose one clean file went through the real pipeline.
func (e *attEnv) ndaJobWithUpload(owner Viewer) (jobID, fileID uuid.UUID) {
	e.t.Helper()
	jobID = e.draft(owner, ndaInput(tagOf()))
	a := e.upload(owner, jobID, "brief.png", pngData)
	if _, err := e.publish(context.Background(), owner, jobID); err != nil {
		e.t.Fatalf("Publish: %v", err)
	}
	return jobID, a.ID
}

func TestAttachment_Content_NDAUnsigned_NDARequired(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID, fileID := e.ndaJobWithUpload(c)
	stale := freelancerViewer()
	e.sign(jobID, stale.AccountID, oldNDA())

	for name, v := range map[string]*Viewer{"guest": nil, "freelancer": ptr(freelancerViewer()), "old nda": &stale} {
		for what, id := range map[string]uuid.UUID{"real file": fileID, "unknown file": uuid.New()} {
			meta, data, err := e.att.Content(ctx, v, jobID, id)
			if !errors.Is(err, ErrNDARequired) || meta != nil || data != nil {
				t.Errorf("%s, %s: %v, %d bytes; want ErrNDARequired and nothing", name, what, err, len(data))
			}
		}
	}
	if _, _, err := e.att.Content(ctx, ptr(freelancerViewer()), uuid.New(), fileID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown job err = %v, want ErrNotFound", err)
	}
}

func TestAttachment_Content_NDASigned_ReturnsBytes(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID, fileID := e.ndaJobWithUpload(c)
	f := e.signed(jobID)

	for name, v := range map[string]*Viewer{"signed": &f, "owner": &c, "moderator": ptr(modViewer())} {
		meta, data, err := e.att.Content(ctx, v, jobID, fileID)
		if err != nil || !bytes.Equal(data, pngData) || meta.ID != fileID {
			t.Errorf("%s: %v, %d bytes", name, err, len(data))
		}
	}
	if _, _, err := e.att.Content(ctx, &f, jobID, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("signed, unknown file err = %v, want ErrNotFound", err)
	}
}
