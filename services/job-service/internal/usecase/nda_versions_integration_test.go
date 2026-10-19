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
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// ADR-014: NDA versions (C2 confirmation, C3 current-version access, C5 atomic
// creation), PDF NDAs (checklist 5), NDA vs. brief separation (checklist 6) and the
// download_nda audit (C4).

var (
	ndaPDF   = []byte("%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n%%EOF\n")
	ndaPDFJS = []byte("%PDF-1.4\n1 0 obj << /Type /Action /S /JavaScript /JS (app.alert(1)) >> endobj\n%%EOF\n")
)

// edited is the general-v2 NDA with one extra article, so its hash differs from the template's.
func edited(extra string) NDAInput {
	in := templateInput("general-v2")
	return NDAInput{Mode: ndaModeTemplate, Template: in.NDATemplate, PenaltyVND: in.NDAPenaltyVND,
		Articles: append(in.NDAArticles, entity.NDAArticle{Title: "Bổ sung", Body: extra})}
}

// asPublished is the NDA a job got from templateInput("general-v2"), as a version input.
func asPublished() NDAInput {
	in := templateInput("general-v2")
	return NDAInput{Mode: ndaModeTemplate, Template: in.NDATemplate, PenaltyVND: in.NDAPenaltyVND, Articles: in.NDAArticles}
}

// newVersion previews in and confirms exactly that preview, as the dialog does.
func (e *env) newVersion(c Viewer, id uuid.UUID, in NDAInput) *entity.NDAVersion {
	e.t.Helper()
	ctx := context.Background()
	p, err := e.jobs.PreviewNDAVersion(ctx, c, id, in)
	if err != nil {
		e.t.Fatalf("PreviewNDAVersion: %v", err)
	}
	ver, err := e.jobs.CreateNDAVersion(ctx, c, id, in, p.BaseVersion, p.Terms.Hash, true, "dialog")
	if err != nil {
		e.t.Fatalf("CreateNDAVersion: %v", err)
	}
	return ver
}

func (e *env) versionCount(id uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.nda_versions WHERE job_id = $1`, id).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

// --- C2: the client confirms the exact content of every version.

func TestPublish_NDAJobWithoutConfirmedHash_400(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.draft(c, templateInput("general-v2"))
	_, err := e.jobs.Publish(ctx, c, id, "", "ua")
	validationField(t, err, "nda_confirmed_hash")
	if j := e.stored(id); j.Status != statusDraft || len(j.NDAHash) != 0 || e.versionCount(id) != 0 {
		t.Fatalf("job = %s, hash %x, %d versions after a refused publish", j.Status, j.NDAHash, e.versionCount(id))
	}
}

func TestPublish_ConfirmedHashStale_409NDAChanged(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	in := templateInput("general-v2")
	id := e.draft(c, in)
	preview, err := e.jobs.NDA(ctx, &c, id, 0)
	if err != nil {
		t.Fatal(err)
	}
	in.NDAArticles[0].Body += " Kể cả bản nháp."
	if _, err := e.jobs.Update(ctx, c, id, in); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Publish(ctx, c, id, preview.Hash, "ua"); !errors.Is(err, ErrNDAChanged) {
		t.Fatalf("publish with the hash of an older preview = %v, want ErrNDAChanged", err)
	}
	if e.stored(id).Status != statusDraft {
		t.Fatal("published anyway")
	}
}

func TestCreateNDAVersion_WithoutConfirm_400(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	p, err := e.jobs.PreviewNDAVersion(ctx, c, id, edited("A"))
	if err != nil {
		t.Fatal(err)
	}
	if e.versionCount(id) != 1 {
		t.Fatal("a preview stored a version")
	}
	_, err = e.jobs.CreateNDAVersion(ctx, c, id, edited("A"), p.BaseVersion, p.Terms.Hash, false, "ua")
	validationField(t, err, "confirm")
	_, err = e.jobs.CreateNDAVersion(ctx, c, id, edited("A"), p.BaseVersion, "", true, "ua")
	validationField(t, err, "nda_confirmed_hash")
	if e.versionCount(id) != 1 {
		t.Fatalf("%d versions after refused calls, want 1", e.versionCount(id))
	}
}

func TestCreateNDAVersion_ConfirmedHashMismatch_409NDAChanged(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	other, err := e.jobs.PreviewNDAVersion(ctx, c, id, edited("B"))
	if err != nil {
		t.Fatal(err)
	}
	// confirmed the preview of B, sent A
	if _, err := e.jobs.CreateNDAVersion(ctx, c, id, edited("A"), 1, other.Terms.Hash, true, "ua"); !errors.Is(err, ErrNDAChanged) {
		t.Fatalf("err = %v, want ErrNDAChanged", err)
	}
	if e.versionCount(id) != 1 {
		t.Fatal("stored a version the client did not confirm")
	}
}

func TestCreateNDAVersion_RecordsActorTimeIPVersionHash(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	c.IP = "203.0.113.7"
	id := e.open(c, templateInput("general-v2"))
	v1 := e.stored(id).NDAHash
	before := time.Now().Add(-time.Second)
	ver := e.newVersion(c, id, edited("A"))

	var (
		version              int
		hash                 []byte
		by                   uuid.UUID
		at                   time.Time
		ip, ua, confirmation string
	)
	if err := e.pool.QueryRow(ctx, `SELECT version, hash, created_by, confirmed_at, host(confirmed_ip), confirmed_user_agent, confirmation
		FROM job.nda_versions WHERE job_id = $1 ORDER BY version DESC LIMIT 1`, id).Scan(&version, &hash, &by, &at, &ip, &ua, &confirmation); err != nil {
		t.Fatal(err)
	}
	if version != 2 || !bytes.Equal(hash, ver.Hash) || by != c.AccountID || at.Before(before) ||
		ip != "203.0.113.7" || ua != "dialog" || confirmation != "explicit" {
		t.Fatalf("row = v%d %x by %s at %s ip %q ua %q %s", version, hash, by, at, ip, ua, confirmation)
	}
	j := e.stored(id)
	if !bytes.Equal(j.NDAHash, ver.Hash) || j.NDAVersion != 2 || bytes.Equal(v1, ver.Hash) {
		t.Fatalf("job hash %x version %d, want the new version", j.NDAHash, j.NDAVersion)
	}
	// version 1 is the publish, confirmed the same way
	if err := e.pool.QueryRow(ctx, `SELECT created_by, confirmed_user_agent, confirmation FROM job.nda_versions
		WHERE job_id = $1 AND version = 1`, id).Scan(&by, &ua, &confirmation); err != nil {
		t.Fatal(err)
	}
	if by != c.AccountID || ua != "test-agent" || confirmation != "explicit" {
		t.Fatalf("version 1 = by %s ua %q %s", by, ua, confirmation)
	}
}

func TestCreateNDAVersion_NotOwner_404(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	if _, err := e.jobs.PreviewNDAVersion(ctx, clientViewer(), id, edited("A")); !errors.Is(err, ErrNotFound) {
		t.Errorf("other client preview = %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.CreateNDAVersion(ctx, clientViewer(), id, edited("A"), 1, "00", true, "ua"); !errors.Is(err, ErrNotFound) {
		t.Errorf("other client create = %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.CreateNDAVersion(ctx, freelancerViewer(), id, edited("A"), 1, "00", true, "ua"); !errors.Is(err, ErrForbidden) {
		t.Errorf("freelancer create = %v, want ErrForbidden", err)
	}
}

func TestCreateNDAVersion_NotOpen_InvalidState(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	draft := e.draft(c, templateInput("general-v2"))
	closed := e.open(c, templateInput("general-v2"))
	if _, err := e.jobs.Close(ctx, c, closed, "hired"); err != nil {
		t.Fatal(err)
	}
	for name, id := range map[string]uuid.UUID{"draft": draft, "closed": closed} {
		if _, err := e.jobs.PreviewNDAVersion(ctx, c, id, edited("A")); !errors.Is(err, ErrInvalidState) {
			t.Errorf("%s: err = %v, want ErrInvalidState", name, err)
		}
	}
}

func TestCreateNDAVersion_VisibilityChange_400(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	public := e.open(c, validInput(tagOf()))
	_, err := e.jobs.PreviewNDAVersion(ctx, c, public, edited("A"))
	validationField(t, err, "visibility")

	nda := e.open(c, templateInput("general-v2"))
	_, err = e.jobs.PreviewNDAVersion(ctx, c, nda, NDAInput{})
	validationField(t, err, "nda_mode")
	// an open nda job cannot leave nda through an edit either
	in := templateInput("general-v2")
	in.Visibility = visPublic
	_, err = e.jobs.Update(ctx, c, nda, in)
	validationField(t, err, "visibility")
}

// --- C5: version creation is atomic and refuses stale or duplicate content.

func TestCreateNDAVersion_BaseVersionStale_409NDAChanged(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	tab2, err := e.jobs.PreviewNDAVersion(ctx, c, id, edited("B")) // second tab previews on version 1
	if err != nil {
		t.Fatal(err)
	}
	e.newVersion(c, id, edited("A")) // first tab publishes version 2
	if _, err := e.jobs.CreateNDAVersion(ctx, c, id, edited("B"), tab2.BaseVersion, tab2.Terms.Hash, true, "ua"); !errors.Is(err, ErrNDAChanged) {
		t.Fatalf("stale base err = %v, want ErrNDAChanged", err)
	}
	if e.versionCount(id) != 2 {
		t.Fatalf("%d versions, want 2", e.versionCount(id))
	}
}

func TestCreateNDAVersion_SameAsCurrent_409Unchanged(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	if _, err := e.jobs.PreviewNDAVersion(ctx, c, id, asPublished()); !errors.Is(err, ErrNDAUnchanged) {
		t.Fatalf("err = %v, want ErrNDAUnchanged", err)
	}
}

func TestCreateNDAVersion_SameAsOld_409VersionExists(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	e.newVersion(c, id, edited("A"))
	_, err := e.jobs.PreviewNDAVersion(ctx, c, id, asPublished())
	var ve *NDAVersionExistsError
	if !errors.As(err, &ve) || ve.Version != 1 {
		t.Fatalf("err = %v, want NDAVersionExistsError{1}", err)
	}
}

func TestConcurrent_TwoVersionPosts_OneWinsOtherNDAChanged(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	ins := []NDAInput{edited("A"), edited("B")}
	hashes := make([]string, 2)
	for i, in := range ins {
		p, err := e.jobs.PreviewNDAVersion(ctx, c, id, in)
		if err != nil {
			t.Fatal(err)
		}
		hashes[i] = p.Terms.Hash
	}
	errs := make([]error, 2)
	var wg sync.WaitGroup
	for i := range ins {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = e.jobs.CreateNDAVersion(ctx, c, id, ins[i], 1, hashes[i], true, "ua")
		}()
	}
	wg.Wait()
	ok, changed := 0, 0
	for _, err := range errs {
		switch {
		case err == nil:
			ok++
		case errors.Is(err, ErrNDAChanged):
			changed++
		default:
			t.Fatalf("unexpected err %v", err)
		}
	}
	if ok != 1 || changed != 1 || e.versionCount(id) != 2 {
		t.Fatalf("ok %d, changed %d, versions %d; want 1, 1, 2", ok, changed, e.versionCount(id))
	}
}

// --- C3: only a signature of the current version opens the details, on every endpoint.

func TestProtectedEndpoints_AfterNewVersion_OldSignerGetsSummary403AndNDARequired(t *testing.T) {
	e := newAttEnv(t, attSettings())
	ctx, c := context.Background(), clientViewer()
	p := NewProposalUsecase(repository.NewStore(e.pool))
	id := e.draft(c, templateInput("general-v2"))
	brief := e.upload(c, id, "brief.png", pngData)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	f := freelancerViewer()
	if _, err := e.jobs.AcceptNDA(ctx, f, id, e.ndaHashOf(id), "ua"); err != nil {
		t.Fatal(err)
	}
	if got, _ := e.jobs.Get(ctx, &f, id); got.Access != viewFull {
		t.Fatalf("signer of v1 access = %s before the bump", got.Access)
	}

	e.newVersion(c, id, edited("A"))

	got, err := e.jobs.Get(ctx, &f, id)
	if err != nil || got.Access != viewSummary || got.Job.Description != "" || len(got.Attachments) != 0 {
		t.Fatalf("Get after bump = %+v, %v; want the summary", got, err)
	}
	page, err := e.jobs.ListOpen(ctx, OpenFilter{Skills: []string{"tpl"}, Limit: 100})
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range page.Items {
		if it.Job.ID == id && it.Access != viewSummary {
			t.Fatal("ListOpen showed the details")
		}
	}
	if _, data, err := e.att.Content(ctx, &f, id, brief.ID); !errors.Is(err, ErrNDARequired) || data != nil {
		t.Fatalf("brief Content = %d bytes, %v; want ErrNDARequired", len(data), err)
	}
	if _, err := p.Submit(ctx, f, id, goodProposal()); !errors.Is(err, ErrNDARequired) {
		t.Fatalf("Submit = %v, want ErrNDARequired", err)
	}

	// signing the new version opens everything again; both signatures stay
	if _, err := e.jobs.AcceptNDA(ctx, f, id, e.ndaHashOf(id), "ua"); err != nil {
		t.Fatal(err)
	}
	if got := e.get(f, id); got.Description == "" {
		t.Fatal("details still hidden after signing v2")
	}
	if n, _, _, _ := e.acceptance(id, f.AccountID); n != 2 {
		t.Fatalf("%d acceptance rows, want 2", n)
	}
}

// Get reads the job and then checks the signature in a second statement; a version
// committed between the two can only turn a full read into a summary, never show the
// new version's job to a reader who signed only the old one.
func TestConcurrent_VersionBumpVsGet_NeverFullOnNewVersionWithoutSignature(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	f := e.signed(id)
	stop := make(chan struct{})
	var wg sync.WaitGroup
	var mu sync.Mutex
	var bad []int
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for {
				select {
				case <-stop:
					return
				default:
				}
				got, err := e.jobs.Get(ctx, &f, id)
				if err == nil && got.Access == viewFull && got.Job.NDAVersion != 1 {
					mu.Lock()
					bad = append(bad, got.Job.NDAVersion)
					mu.Unlock()
				}
			}
		}()
	}
	for i := range 5 {
		e.newVersion(c, id, edited(string(rune('A'+i))))
	}
	close(stop)
	wg.Wait()
	if len(bad) > 0 {
		t.Fatalf("full reads of versions %v by a signer of version 1", bad)
	}
}

// Submit checks the signature under the job's row lock, the lock version creation
// holds: a submit that waits behind a new version sees that version.
func TestConcurrent_VersionBumpVsSubmit_Serialized(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	p := NewProposalUsecase(repository.NewStore(e.pool))
	id := e.open(c, templateInput("general-v2"))
	f := e.signed(id)

	tx, err := e.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT 1 FROM job.jobs WHERE id = $1 FOR UPDATE`, id); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { _, err := p.Submit(ctx, f, id, goodProposal()); done <- err }()
	select {
	case err := <-done:
		t.Fatalf("Submit did not wait for the job lock: %v", err)
	case <-time.After(300 * time.Millisecond):
	}
	// a new version commits while the submit waits
	h := oldNDA()
	h[0] ^= 0xff
	if _, err := tx.Exec(ctx, `INSERT INTO job.nda_versions (job_id, version, mode, template, hash, created_by, confirmed_at, confirmation)
		VALUES ($1, 2, 'template', 'nda-v1', $2, $3, now(), 'explicit')`, id, h, c.AccountID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `UPDATE job.jobs SET nda_hash = $2 WHERE id = $1`, id, h); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; !errors.Is(err, ErrNDARequired) {
		t.Fatalf("Submit behind the bump = %v, want ErrNDARequired", err)
	}
}

func TestNDA_OldSigner_CanReadSignedVersionNotOthers(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	f := e.signed(id)
	e.newVersion(c, id, edited("A"))
	e.newVersion(c, id, edited("B"))

	v1, err := e.jobs.NDA(ctx, &f, id, 1)
	if err != nil || v1.Version != 1 || !v1.Accepted || v1.Current {
		t.Fatalf("signed v1 = %+v, %v", v1, err)
	}
	cur, err := e.jobs.NDA(ctx, &f, id, 0)
	if err != nil || cur.Version != 3 || !cur.Current || cur.Accepted || len(cur.SignedVersions) != 1 || cur.SignedVersions[0] != 1 {
		t.Fatalf("current = %+v, %v", cur, err)
	}
	if _, err := e.jobs.NDA(ctx, &f, id, 2); !errors.Is(err, ErrNotFound) {
		t.Errorf("unsigned old version = %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.NDA(ctx, ptr(freelancerViewer()), id, 1); !errors.Is(err, ErrNotFound) {
		t.Errorf("stranger reads v1 = %v, want ErrNotFound", err)
	}
	for name, v := range map[string]Viewer{"owner": c, "moderator": modViewer()} {
		if got, err := e.jobs.NDA(ctx, &v, id, 2); err != nil || got.Version != 2 {
			t.Errorf("%s reads v2 = %+v, %v", name, got, err)
		}
	}
	if _, err := e.jobs.NDA(ctx, &c, id, 9); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing version = %v, want ErrNotFound", err)
	}
}

func TestProposals_SubmittedBeforeBump_StillListed(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	p := NewProposalUsecase(repository.NewStore(e.pool))
	id := e.open(c, templateInput("general-v2"))
	f := e.signed(id)
	prop, err := p.Submit(ctx, f, id, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	e.newVersion(c, id, edited("A"))
	list, err := p.ListForJob(ctx, c, id)
	if err != nil || len(list) != 1 || list[0].ID != prop.ID || list[0].Status != "submitted" {
		t.Fatalf("ListForJob after bump = %+v, %v", list, err)
	}
}

func TestAcceptNDA_ReturnsVersion(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	f := freelancerViewer()
	a1, err := e.jobs.AcceptNDA(ctx, f, id, e.ndaHashOf(id), "ua")
	if err != nil || a1.Version != 1 {
		t.Fatalf("v1 accept = %+v, %v", a1, err)
	}
	e.newVersion(c, id, edited("A"))
	a2, err := e.jobs.AcceptNDA(ctx, f, id, e.ndaHashOf(id), "ua")
	if err != nil || a2.Version != 2 {
		t.Fatalf("v2 accept = %+v, %v", a2, err)
	}
	if n, _, _, _ := e.acceptance(id, f.AccountID); n != 2 {
		t.Fatalf("%d rows, want one per version", n)
	}
}

// --- PDF NDAs: only a file that passed its scan can be published (checklist 5).

// fileJob is the owner's nda draft in file mode with one NDA upload declared as pdf;
// complete says whether the upload is finished (scanned) too.
func (e *attEnv) fileJob(c Viewer, data []byte, complete bool) (uuid.UUID, *entity.Attachment) {
	e.t.Helper()
	ctx := context.Background()
	in := ndaInput(tagOf())
	in.NDAMode, in.NDAPenaltyVND, in.NDAExtraTerms = ndaModeFile, 0, ""
	id := e.draft(c, in)
	req := fileReq("nda.pdf", data)
	req.Purpose = purposeNDA
	up, err := e.att.Submit(ctx, c, id, req)
	if err != nil {
		e.t.Fatalf("Submit nda: %v", err)
	}
	_ = e.blob.Put(ctx, "stg", up.Attachment.StorageKey, data)
	a := up.Attachment
	if complete {
		if a, err = e.att.Complete(ctx, c, id, a.ID); err != nil {
			e.t.Fatalf("Complete nda: %v", err)
		}
	}
	in.NDAFileID = &up.Attachment.ID
	if _, err := e.jobs.Update(ctx, c, id, in); err != nil {
		e.t.Fatalf("Update nda_file_id: %v", err)
	}
	return id, a
}

func TestPublish_FileMode_Pending_409Scanning(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, _ := e.fileJob(c, ndaPDF, false)
	if _, err := e.jobs.NDA(ctx, &c, id, 0); !errors.Is(err, ErrNDAFileScanning) {
		t.Errorf("preview = %v, want ErrNDAFileScanning", err)
	}
	if _, err := e.jobs.Publish(ctx, c, id, "00", "ua"); !errors.Is(err, ErrNDAFileScanning) {
		t.Fatalf("publish = %v, want ErrNDAFileScanning", err)
	}
}

func TestPublish_FileMode_Rejected_422WithReason(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, a := e.fileJob(c, ndaPDFJS, true)
	if a.ScanStatus != scanRejected || a.RejectReason != "active_content" || e.sc.count() != 0 {
		t.Fatalf("upload = %s %q, %d scans; want rejected by inspection", a.ScanStatus, a.RejectReason, e.sc.count())
	}
	_, err := e.jobs.Publish(ctx, c, id, "00", "ua")
	var re *NDAFileRejectedError
	if !errors.As(err, &re) || re.Reason != "active_content" {
		t.Fatalf("publish = %v, want NDAFileRejectedError(active_content)", err)
	}
}

func TestPublish_FileMode_Clean_OK_PenaltyNil(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, a := e.fileJob(c, ndaPDF, true)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	var mode string
	var file *uuid.UUID
	var hash []byte
	var penalty *int64
	if err := e.pool.QueryRow(ctx, `SELECT mode, file_id, hash, penalty_vnd FROM job.nda_versions WHERE job_id = $1 AND version = 1`, id).
		Scan(&mode, &file, &hash, &penalty); err != nil {
		t.Fatal(err)
	}
	if mode != ndaModeFile || file == nil || *file != a.ID || !bytes.Equal(hash, a.ContentHash) || penalty != nil {
		t.Fatalf("version 1 = %s %v %x penalty %v", mode, file, hash, penalty)
	}
	terms, err := e.jobs.NDA(ctx, ptr(freelancerViewer()), id, 0)
	if err != nil || terms.File == nil || terms.File.Filename != "nda.pdf" || terms.Text != "" {
		t.Fatalf("terms = %+v, %v", terms, err)
	}
}

func TestUploadNDA_NotPDF_400(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id := e.draft(c, ndaInput(tagOf()))
	req := fileReq("nda.docx", []byte("PK"))
	req.Purpose = purposeNDA
	_, err := e.att.Submit(ctx, c, id, req)
	validationField(t, err, "filename")
	req = fileReq("nda.pdf", ndaPDF)
	req.Purpose = "contract"
	_, err = e.att.Submit(ctx, c, id, req)
	validationField(t, err, "purpose")
}

func TestNDAFile_ScannerDown_StaysPendingThenRescan(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	e.sc.err = errors.New("clamd down")
	id, a := e.fileJob(c, ndaPDF, false)
	if _, err := e.att.Complete(ctx, c, id, a.ID); !errors.Is(err, ErrScanUnavailable) {
		t.Fatalf("Complete = %v, want ErrScanUnavailable", err)
	}
	if status, _, _ := e.state(a.ID); status != scanPending {
		t.Fatalf("status = %s, want pending", status)
	}
	if _, err := e.jobs.Publish(ctx, c, id, "00", "ua"); !errors.Is(err, ErrNDAFileScanning) {
		t.Fatalf("publish = %v, want ErrNDAFileScanning", err)
	}
	e.sc.mu.Lock()
	e.sc.err = nil
	e.sc.mu.Unlock()
	if got, err := e.att.Complete(ctx, c, id, a.ID); err != nil || got.ScanStatus != scanClean {
		t.Fatalf("retry Complete = %+v, %v", got, err)
	}
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatalf("publish after the scan = %v", err)
	}
}

// --- Checklist 6: reading the NDA opens nothing else.

func TestAttachmentContent_NDAPurpose_404(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, a := e.fileJob(c, ndaPDF, true)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	f := e.signed(id)
	for name, v := range map[string]Viewer{"owner": c, "signer": f} {
		if _, data, err := e.att.Content(ctx, &v, id, a.ID); !errors.Is(err, ErrNotFound) || data != nil {
			t.Errorf("%s: Content of the NDA file = %d bytes, %v; want ErrNotFound", name, len(data), err)
		}
	}
}

func TestUpdate_NDAFileIDOfBrief_400(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	in := ndaInput(tagOf())
	id := e.draft(c, in)
	brief := e.upload(c, id, "brief.png", pngData)
	in.NDAMode, in.NDAFileID = ndaModeFile, &brief.ID
	_, err := e.jobs.Update(ctx, c, id, in)
	validationField(t, err, "nda_file_id")
}

func TestNDAFile_UnsignedReader_200ButDetailsStillSummary(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, nda := e.fileJob(c, ndaPDF, true)
	brief := e.upload(c, id, "brief.png", pngData)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	f := freelancerViewer()
	a, data, err := e.att.NDAFile(ctx, &f, id, 0)
	if err != nil || a.ID != nda.ID || !bytes.Equal(data, ndaPDF) {
		t.Fatalf("NDAFile = %v, %d bytes, %v", a, len(data), err)
	}
	if got, _ := e.jobs.Get(ctx, &f, id); got.Access != viewSummary {
		t.Fatalf("access after reading the NDA = %s, want summary", got.Access)
	}
	if _, _, err := e.att.Content(ctx, &f, id, brief.ID); !errors.Is(err, ErrNDARequired) {
		t.Fatalf("brief after reading the NDA = %v, want ErrNDARequired", err)
	}
	if _, data, err := e.att.NDAFile(ctx, nil, id, 0); !errors.Is(err, ErrNotFound) || data != nil {
		t.Fatalf("anonymous NDAFile = %d bytes, %v; want ErrNotFound", len(data), err)
	}
}

func TestGet_ListsNoNDAPurposeAttachments(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, nda := e.fileJob(c, ndaPDF, true)
	brief := e.upload(c, id, "brief.png", pngData)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	f := e.signed(id)
	for name, v := range map[string]Viewer{"owner": c, "signer": f} {
		ids := e.visible(&v, id)
		if len(ids) != 1 || ids[0] != brief.ID {
			t.Errorf("%s sees %v, want only the brief (not NDA file %s)", name, ids, nda.ID)
		}
	}
}

// --- C4: downloading the NDA file is audited; reading the NDA text is not (D7).

func TestNDAFile_DownloadAudit(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, nda := e.fileJob(c, ndaPDF, true)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	f, m := freelancerViewer(), modViewer()
	f.IP = "198.51.100.4"
	for _, v := range []Viewer{f, m, f} {
		if _, _, err := e.att.NDAFile(ctx, &v, id, 0); err != nil {
			t.Fatal(err)
		}
	}
	if _, _, err := e.att.NDAFile(ctx, &c, id, 0); err != nil {
		t.Fatal(err)
	}
	rows := e.accessRows(id)
	byAccount := map[uuid.UUID]int{}
	for _, r := range rows {
		if r.Action != actionDownloadNDA || r.AttachmentID == nil || *r.AttachmentID != nda.ID {
			t.Fatalf("row = %+v, want download_nda of the NDA file", r)
		}
		byAccount[r.AccountID]++
	}
	if byAccount[f.AccountID] != 2 || byAccount[m.AccountID] != 1 || byAccount[c.AccountID] != 0 {
		t.Fatalf("logged downloads = %v; want freelancer 2 (no dedupe), moderator 1, owner 0", byAccount)
	}
}

func TestNDAFile_LogFails_NoBytes(t *testing.T) {
	e, ctx, c := newAttEnv(t, attSettings()), context.Background(), clientViewer()
	id, _ := e.fileJob(c, ndaPDF, true)
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	f := freelancerViewer()
	e.failAccessLogFor(f.AccountID)
	if a, data, err := e.att.NDAFile(ctx, &f, id, 0); err == nil || a != nil || data != nil {
		t.Fatalf("NDAFile with a failing log = %v, %d bytes, %v; want an error and nothing", a, len(data), err)
	}
}

func TestNDAText_NotLogged(t *testing.T) {
	e, ctx, c := newEnv(t), context.Background(), clientViewer()
	id := e.open(c, templateInput("general-v2"))
	f := freelancerViewer()
	if _, err := e.jobs.NDA(ctx, &f, id, 0); err != nil {
		t.Fatal(err)
	}
	if rows := e.accessRows(id); len(rows) != 0 {
		t.Fatalf("reading the NDA text logged %+v", rows)
	}
}
