package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

var (
	testKey = bytes.Repeat([]byte{7}, 32)
	// pngData is a real (decodable) PNG: brief images are decoded for moderation (ADR-035).
	pngData = encodePNG(8, 8)
	// eicarPNG sniffs as a PNG (passes Inspect) and carries the EICAR test string.
	eicarPNG = append(append([]byte(nil), pngData[:8]...),
		[]byte(`X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`)...)
)

type attEnv struct {
	*env
	att  *AttachmentUsecase
	blob *fakeBlob
	sc   *fakeScanner
}

func attSettings() AttachmentSettings {
	return AttachmentSettings{StagingBucket: "stg", AttachBucket: "att", MaxBytes: 1 << 20, MaxFiles: 10,
		UploadTTL: 15 * time.Minute, RescanAfter: 168 * time.Hour, StrikeWindow: 720 * time.Hour, StrikeLimit: 2,
		DataKey: testKey}
}

func newAttEnv(t *testing.T, cfg AttachmentSettings) *attEnv {
	e := newEnv(t)
	blob, sc := &fakeBlob{objs: map[string][]byte{}}, &fakeScanner{}
	return &attEnv{env: e, blob: blob, sc: sc, att: NewAttachmentUsecase(repository.NewStore(e.pool), blob, sc, cfg)}
}

func fileReq(name string, data []byte) AttachmentRequest {
	sum := sha256.Sum256(data)
	return AttachmentRequest{Filename: name, Size: int64(len(data)), SHA256: hex.EncodeToString(sum[:])}
}

// submit declares a file and PUTs it to staging (as the browser would).
func (e *attEnv) submit(v Viewer, jobID uuid.UUID, name string, data []byte) *entity.Attachment {
	e.t.Helper()
	up, err := e.att.Submit(context.Background(), v, jobID, fileReq(name, data))
	if err != nil {
		e.t.Fatalf("Submit %s: %v", name, err)
	}
	_ = e.blob.Put(context.Background(), "stg", up.Attachment.StorageKey, data)
	return up.Attachment
}

// upload submits, PUTs and completes one file; Complete must not fail. An image is
// approved by moderation as well (completeImage leaves it pending).
func (e *attEnv) upload(v Viewer, jobID uuid.UUID, name string, data []byte) *entity.Attachment {
	e.t.Helper()
	got := e.completeImage(v, jobID, name, data)
	if got.Moderation == "pending" {
		e.moderate(jobID, got.ID, "safe")
		got.Moderation = "approved"
	}
	return got
}

func (e *attEnv) has(bucket, key string) bool {
	_, err := e.blob.Get(context.Background(), bucket, key, 1<<30)
	return err == nil
}

// state reads an attachment row straight from the table (removed rows too).
func (e *attEnv) state(id uuid.UUID) (status, reason string, deleted bool) {
	e.t.Helper()
	if err := e.pool.QueryRow(context.Background(), `SELECT scan_status, coalesce(reject_reason,''), deleted_at IS NOT NULL
		FROM job.attachments WHERE id = $1`, id).Scan(&status, &reason, &deleted); err != nil {
		e.t.Fatal(err)
	}
	return status, reason, deleted
}

func (e *attEnv) visible(v *Viewer, jobID uuid.UUID) []uuid.UUID {
	e.t.Helper()
	got, err := e.jobs.Get(context.Background(), v, jobID)
	if err != nil {
		e.t.Fatal(err)
	}
	ids := make([]uuid.UUID, len(got.Attachments))
	for i, a := range got.Attachments {
		ids[i] = a.ID
	}
	return ids
}

func zipWith(t *testing.T, name, body string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, err := zw.Create(name)
	if err == nil {
		_, err = w.Write([]byte(body))
	}
	if err == nil {
		err = zw.Close()
	}
	if err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func freelancerViewer() Viewer { return Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}} }

func TestAttachment_CleanPNG_SealedAndClean(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	before := time.Now()
	up, err := e.att.Submit(ctx, c, jobID, fileReq("  Brief‮.png ", pngData))
	if err != nil {
		t.Fatal(err)
	}
	a := up.Attachment
	if a.ScanStatus != "pending" || a.Filename != "Brief.png" || a.StorageKey != "jobs/"+jobID.String()+"/"+a.ID.String() ||
		!strings.Contains(up.UploadURL, "/stg/"+a.StorageKey) || up.ExpiresAt.Before(before.Add(14*time.Minute)) {
		t.Fatalf("submit = %+v %+v", up, a)
	}
	if _, err := e.att.Complete(ctx, c, jobID, a.ID); !errors.Is(err, ErrUploadMismatch) {
		t.Fatalf("complete before upload err = %v, want ErrUploadMismatch", err)
	}
	_ = e.blob.Put(ctx, "stg", a.StorageKey, pngData)
	if _, err := e.att.Complete(ctx, clientViewer(), jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger complete err = %v, want ErrNotFound", err)
	}
	got, err := e.att.Complete(ctx, c, jobID, a.ID)
	if err != nil || got.ScanStatus != "clean" || got.MimeType != "image/png" || got.ScannedAt == nil || got.RejectReason != "" {
		t.Fatalf("complete = %+v, %v", got, err)
	}
	sealed, err := e.blob.Get(ctx, "att", a.StorageKey, 1<<20)
	if err != nil || bytes.Equal(sealed, pngData) || bytes.Contains(sealed, pngData[:8]) {
		t.Fatalf("attach object must hold the sealed copy: %v", err)
	}
	if plain, err := crypto.Open(testKey, sealed); err != nil || !bytes.Equal(plain, pngData) {
		t.Fatalf("sealed copy does not open to the upload: %v", err)
	}
	if e.has("stg", a.StorageKey) {
		t.Fatal("staging copy must be removed")
	}
	calls := e.sc.count()
	if again, err := e.att.Complete(ctx, c, jobID, a.ID); err != nil || again.ScanStatus != "clean" || e.sc.count() != calls {
		t.Fatalf("repeat complete = %+v, %v (scans %d -> %d)", again, err, calls, e.sc.count())
	}
	if _, err := e.publish(ctx, c, jobID); err != nil {
		t.Fatal(err)
	}
	e.moderate(jobID, a.ID, "safe") // an image is shown to others once approved (ADR-035)
	for name, v := range map[string]*Viewer{"guest": nil, "owner": &c} {
		meta, data, err := e.att.Content(ctx, v, jobID, a.ID)
		if err != nil || !bytes.Equal(data, pngData) || meta.MimeType != "image/png" || meta.Filename != "Brief.png" {
			t.Fatalf("%s content = %+v, %v", name, meta, err)
		}
	}
	if !slices.Equal(e.visible(nil, jobID), []uuid.UUID{a.ID}) {
		t.Fatal("guest must see the clean file")
	}
}

func TestAttachment_EICAR_RejectedInfected(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	got := e.upload(c, jobID, "scan.png", eicarPNG)
	if got.ScanStatus != "rejected" || got.RejectReason != "infected" || got.ScannedAt == nil {
		t.Fatalf("complete = %+v", got)
	}
	if e.has("stg", got.StorageKey) || e.has("att", got.StorageKey) {
		t.Fatal("an infected file must be gone from staging and never stored")
	}
	if ids := e.visible(nil, jobID); len(ids) != 0 {
		t.Fatalf("guest sees %v, want no files", ids)
	}
	if ids := e.visible(&c, jobID); !slices.Equal(ids, []uuid.UUID{got.ID}) {
		t.Fatalf("owner sees %v, want the rejected file listed", ids)
	}
	for name, v := range map[string]*Viewer{"guest": nil, "owner": &c} {
		if _, _, err := e.att.Content(ctx, v, jobID, got.ID); !errors.Is(err, ErrNotFound) {
			t.Fatalf("%s content err = %v, want ErrNotFound", name, err)
		}
	}
	if again, err := e.att.Complete(ctx, c, jobID, got.ID); err != nil || again.RejectReason != "infected" {
		t.Fatalf("repeat complete = %+v, %v", again, err)
	}
}

func TestAttachment_Heuristic_RejectedHeuristic(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	e.sc.set(filescan.Result{Infected: true, Signature: "Heuristics.Encrypted.Zip"}, nil)
	if got := e.upload(c, jobID, "brief.png", pngData); got.ScanStatus != "rejected" || got.RejectReason != "heuristic" {
		t.Fatalf("complete = %+v", got)
	}
}

func TestAttachment_ScanSizeLimit_RejectedSize(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	e.sc.set(filescan.Result{}, filescan.ErrSizeLimit)
	got := e.upload(c, jobID, "brief.png", pngData)
	if got.ScanStatus != "rejected" || got.RejectReason != "size" || e.has("stg", got.StorageKey) || e.has("att", got.StorageKey) {
		t.Fatalf("complete = %+v", got)
	}
}

func TestAttachment_ZipWithExe_RejectedArchive(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	got := e.upload(c, jobID, "assets.zip", zipWith(t, "setup.exe", "MZ fake"))
	if got.ScanStatus != "rejected" || got.RejectReason != "archive" || e.sc.count() != 0 {
		t.Fatalf("complete = %+v, scans = %d", got, e.sc.count())
	}
	if e.has("stg", got.StorageKey) || e.has("att", got.StorageKey) {
		t.Fatal("a rejected file must leave staging and never be stored")
	}
	// Extension/content mismatch is rejected before the scanner too.
	if got := e.upload(c, jobID, "photo.png", []byte("%PDF-1.4 not a png")); got.RejectReason != "type_mismatch" || e.sc.count() != 0 {
		t.Fatalf("mismatch = %+v, scans = %d", got, e.sc.count())
	}
}

func TestAttachment_ScannerDown_PendingAnd503(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.submit(c, jobID, "brief.png", pngData)
	e.sc.set(filescan.Result{}, errors.New("dial tcp clamav:3310: connection refused"))
	if _, err := e.att.Complete(ctx, c, jobID, a.ID); !errors.Is(err, ErrScanUnavailable) {
		t.Fatalf("complete err = %v, want ErrScanUnavailable", err)
	}
	if status, _, _ := e.state(a.ID); status != "pending" || !e.has("stg", a.StorageKey) || e.has("att", a.StorageKey) {
		t.Fatalf("status = %s: an unscanned file must stay pending in staging", status)
	}
	if _, _, err := e.att.Content(ctx, &c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("content err = %v: an unscanned file must never be served", err)
	}
	_, err := e.publish(ctx, c, jobID)
	var pe *PendingError
	if !errors.As(err, &pe) || !slices.Equal(pe.IDs, []uuid.UUID{a.ID}) {
		t.Fatalf("publish err = %v, want PendingError{%s}", err, a.ID)
	}
	e.sc.set(filescan.Result{}, nil) // clamd back: the retry passes
	if got, err := e.att.Complete(ctx, c, jobID, a.ID); err != nil || got.ScanStatus != "clean" {
		t.Fatalf("retry = %+v, %v", got, err)
	}
	if _, err := e.publish(ctx, c, jobID); err != nil {
		t.Fatalf("publish after retry: %v", err)
	}
}

func TestAttachment_HashMismatch_StaysPending(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.submit(c, jobID, "brief.png", pngData)
	sameSize := bytes.Clone(pngData)
	sameSize[len(sameSize)-1] = 1
	for name, data := range map[string][]byte{"other bytes": sameSize, "other size": append(bytes.Clone(pngData), 0)} {
		_ = e.blob.Put(ctx, "stg", a.StorageKey, data)
		if _, err := e.att.Complete(ctx, c, jobID, a.ID); !errors.Is(err, ErrUploadMismatch) {
			t.Fatalf("%s: err = %v, want ErrUploadMismatch", name, err)
		}
		if status, _, _ := e.state(a.ID); status != "pending" {
			t.Fatalf("%s: status = %s, want pending", name, status)
		}
	}
	if e.sc.count() != 0 {
		t.Fatal("a mismatched upload must not reach the scanner")
	}
	_ = e.blob.Put(ctx, "stg", a.StorageKey, pngData) // the right file, re-PUT while the link is valid
	if got, err := e.att.Complete(ctx, c, jobID, a.ID); err != nil || got.ScanStatus != "clean" {
		t.Fatalf("complete = %+v, %v", got, err)
	}
}

func TestAttachment_CompleteAfterWindow_UploadMismatch(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.submit(c, jobID, "brief.png", pngData)
	// The staging object expires after a day; a 25-hour-old declaration is a stale tab.
	if _, err := e.pool.Exec(ctx, `UPDATE job.attachments SET created_at = created_at - interval '25 hours' WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	read := false
	e.blob.onGet = func() { read = true }
	_, err := e.att.Complete(ctx, c, jobID, a.ID)
	if !errors.Is(err, ErrUploadMismatch) || !strings.Contains(err.Error(), "upload window expired") {
		t.Fatalf("err = %v, want ErrUploadMismatch: upload window expired", err)
	}
	if read || e.sc.count() != 0 {
		t.Fatalf("staging read = %v, scans = %d; an expired upload must be refused before either", read, e.sc.count())
	}
	if status, _, _ := e.state(a.ID); status != "pending" {
		t.Fatalf("status = %s, want pending (the owner removes it)", status)
	}
	if err := e.att.Remove(ctx, c, jobID, a.ID); err != nil {
		t.Fatalf("Remove of the expired file: %v", err)
	}
}

func TestAttachment_DisallowedExt_Validation(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	for _, name := range []string{"brief.rar", "a.svg", "", "  ", "invoice‮fdp.exe", "brief.pdf.exe", "noext"} {
		var ve *ValidationError
		if _, err := e.att.Submit(ctx, c, jobID, fileReq(name, pngData)); !errors.As(err, &ve) || ve.Fields["filename"] == "" {
			t.Errorf("%q: err = %v, want ValidationError on filename", name, err)
		}
	}
	for name, tc := range map[string]struct {
		req   AttachmentRequest
		field string
	}{
		"empty":     {AttachmentRequest{Filename: "a.png", Size: 0, SHA256: strings.Repeat("a", 64)}, "size"},
		"too big":   {AttachmentRequest{Filename: "a.png", Size: 1<<20 + 1, SHA256: strings.Repeat("a", 64)}, "size"},
		"short sha": {AttachmentRequest{Filename: "a.png", Size: 3, SHA256: "abc"}, "sha256"},
		"bad hex":   {AttachmentRequest{Filename: "a.png", Size: 3, SHA256: strings.Repeat("z", 64)}, "sha256"},
	} {
		var ve *ValidationError
		if _, err := e.att.Submit(ctx, c, jobID, tc.req); !errors.As(err, &ve) || ve.Fields[tc.field] == "" {
			t.Errorf("%s: err = %v, want ValidationError on %s", name, err, tc.field)
		}
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("A.PNG", pngData)); err != nil {
		t.Fatalf("upper-case extension: %v", err)
	}
	if _, err := e.att.Submit(ctx, clientViewer(), jobID, fileReq("a.png", pngData)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger err = %v, want ErrNotFound", err)
	}
	if _, err := e.att.Submit(ctx, freelancerViewer(), jobID, fileReq("a.png", pngData)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	if _, err := e.att.Submit(ctx, c, uuid.New(), fileReq("a.png", pngData)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown job err = %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.Close(ctx, c, jobID, "cancelled"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("a.png", pngData)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("closed job err = %v, want ErrInvalidState", err)
	}
}

func TestAttachment_OverLimit_AttachmentLimit(t *testing.T) {
	cfg := attSettings()
	cfg.MaxFiles = 2
	e, ctx := newAttEnv(t, cfg), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	if got := e.upload(c, jobID, "bad.zip", zipWith(t, "run.bat", "echo")); got.ScanStatus != "rejected" {
		t.Fatalf("setup: %+v", got)
	}
	first := e.submit(c, jobID, "a.png", pngData)
	e.submit(c, jobID, "b.png", pngData)
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("c.png", pngData)); !errors.Is(err, ErrAttachmentLimit) {
		t.Fatalf("third err = %v, want ErrAttachmentLimit", err)
	}
	if err := e.att.Remove(ctx, c, jobID, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("c.png", pngData)); err != nil {
		t.Fatalf("after remove: %v (a removed file frees its slot)", err)
	}
}

func TestAttachment_RemovePending_UnblocksPublish(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.submit(c, jobID, "brief.png", pngData) // the tab closed before Complete
	_, err := e.publish(ctx, c, jobID)
	var pe *PendingError
	if !errors.As(err, &pe) || !slices.Equal(pe.IDs, []uuid.UUID{a.ID}) {
		t.Fatalf("publish err = %v, want PendingError{%s}", err, a.ID)
	}
	if err := e.att.Remove(ctx, clientViewer(), jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger remove err = %v, want ErrNotFound", err)
	}
	if err := e.att.Remove(ctx, Viewer{AccountID: c.AccountID, Roles: []string{"FREELANCER"}}, jobID, a.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer remove err = %v, want ErrForbidden", err)
	}
	if err := e.att.Remove(ctx, c, jobID, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, _, deleted := e.state(a.ID); !deleted || e.has("stg", a.StorageKey) {
		t.Fatal("remove must soft-delete the row and drop the staging object")
	}
	if err := e.att.Remove(ctx, c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second remove err = %v, want ErrNotFound", err)
	}
	if _, err := e.att.Complete(ctx, c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("complete after remove err = %v, want ErrNotFound", err)
	}
	if _, err := e.publish(ctx, c, jobID); err != nil {
		t.Fatalf("publish after remove: %v", err)
	}
	// A clean file is removable too, and its sealed copy goes with it.
	clean := e.upload(c, jobID, "logo.png", pngData)
	if err := e.att.Remove(ctx, c, jobID, clean.ID); err != nil || e.has("att", clean.StorageKey) {
		t.Fatalf("remove clean: %v (sealed copy left: %v)", err, e.has("att", clean.StorageKey))
	}
	if ids := e.visible(&c, jobID); len(ids) != 0 {
		t.Fatalf("owner still sees %v", ids)
	}
	if _, _, err := e.att.Content(ctx, &c, jobID, clean.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("content after remove err = %v, want ErrNotFound", err)
	}
}

func TestAttachment_TwoMalwareUploads_PostingBlocked(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	e.upload(c, jobID, "one.png", eicarPNG)
	e.sc.set(filescan.Result{Infected: true, Signature: "Win.Trojan.Agent-1"}, nil)
	got := e.upload(c, jobID, "two.png", pngData) // one strike does not block
	if got.RejectReason != "infected" {
		t.Fatalf("second = %+v", got)
	}
	// A removed file still counts as a strike.
	if err := e.att.Remove(ctx, c, jobID, got.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("three.png", pngData)); !errors.Is(err, ErrPostingBlocked) {
		t.Fatalf("Submit err = %v, want ErrPostingBlocked", err)
	}
	if _, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf())); !errors.Is(err, ErrPostingBlocked) {
		t.Fatalf("CreateDraft err = %v, want ErrPostingBlocked", err)
	}
	if _, err := e.publish(ctx, c, jobID); !errors.Is(err, ErrPostingBlocked) {
		t.Fatalf("Publish err = %v, want ErrPostingBlocked", err)
	}
}

// A heuristic verdict means "could not be checked" (encrypted, macro, scan
// limit), not malware: the file stays rejected but is no strike.
func TestAttachment_TwoHeuristicRejections_NotBlocked(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	for i, sig := range []string{"Heuristics.Encrypted.Zip", "Heuristics.Limits.Exceeded.MaxScanTime"} {
		e.sc.set(filescan.Result{Infected: true, Signature: sig}, nil)
		if got := e.upload(c, jobID, "f"+string(rune('a'+i))+".png", pngData); got.ScanStatus != "rejected" || got.RejectReason != "heuristic" {
			t.Fatalf("%s: complete = %+v", sig, got)
		}
	}
	e.sc.set(filescan.Result{}, nil)
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("c.png", pngData)); err != nil {
		t.Fatalf("Submit after two heuristic rejections: %v", err)
	}
	if _, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf())); err != nil {
		t.Fatalf("CreateDraft after two heuristic rejections: %v", err)
	}
}

// A re-scan that hits a clamd limit could not check the file: keep it (clean,
// sealed copy kept) and answer 503, never reject or delete it (ruling 41).
func TestAttachment_StaleRescanScanLimit_UnavailableAndKept(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.upload(c, jobID, "brief.png", pngData)
	if _, err := e.pool.Exec(ctx, `UPDATE job.attachments SET scanned_at = now() - interval '8 days' WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	e.sc.set(filescan.Result{Infected: true, Signature: "Heuristics.Limits.Exceeded.MaxScanTime"}, nil)
	if _, _, err := e.att.Content(ctx, nil, jobID, a.ID); !errors.Is(err, ErrScanUnavailable) {
		t.Fatalf("content err = %v, want ErrScanUnavailable", err)
	}
	if status, reason, deleted := e.state(a.ID); status != "clean" || reason != "" || deleted || !e.has("att", a.StorageKey) {
		t.Fatalf("row = %s/%s deleted=%v, sealed kept=%v; want clean and kept", status, reason, deleted, e.has("att", a.StorageKey))
	}
	e.sc.set(filescan.Result{}, nil)
	if _, data, err := e.att.Content(ctx, nil, jobID, a.ID); err != nil || !bytes.Equal(data, pngData) {
		t.Fatalf("content after the scanner recovers: %v", err)
	}
}

func TestAttachment_StaleRescanInfected_NotFound(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.upload(c, jobID, "brief.png", pngData)
	if _, err := e.pool.Exec(ctx, `UPDATE job.attachments SET scanned_at = now() - interval '8 days' WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	e.sc.set(filescan.Result{Infected: true, Signature: "Win.Trojan.NewSig-1"}, nil) // signatures updated since upload
	if _, _, err := e.att.Content(ctx, nil, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("content err = %v, want ErrNotFound", err)
	}
	if status, reason, _ := e.state(a.ID); status != "rejected" || reason != "infected" {
		t.Fatalf("row = %s/%s, want rejected/infected", status, reason)
	}
	if e.has("att", a.StorageKey) {
		t.Fatal("the infected sealed copy must be removed")
	}
	if ids := e.visible(nil, jobID); len(ids) != 0 {
		t.Fatalf("guest sees %v after the rescan", ids)
	}
}

func TestAttachment_StaleRescanCleanOrDown_RefreshedOr503(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.upload(c, jobID, "brief.png", pngData)
	calls := e.sc.count()
	if _, _, err := e.att.Content(ctx, nil, jobID, a.ID); err != nil || e.sc.count() != calls {
		t.Fatalf("fresh content: %v (scans %d -> %d, want no rescan)", err, calls, e.sc.count())
	}
	age := func() {
		if _, err := e.pool.Exec(ctx, `UPDATE job.attachments SET scanned_at = now() - interval '8 days' WHERE id = $1`, a.ID); err != nil {
			t.Fatal(err)
		}
	}
	age()
	e.sc.set(filescan.Result{}, errors.New("clamd timeout"))
	if _, _, err := e.att.Content(ctx, nil, jobID, a.ID); !errors.Is(err, ErrScanUnavailable) {
		t.Fatalf("scanner down err = %v, want ErrScanUnavailable", err)
	}
	e.sc.set(filescan.Result{}, nil)
	meta, data, err := e.att.Content(ctx, nil, jobID, a.ID)
	if err != nil || !bytes.Equal(data, pngData) || meta.ScannedAt == nil || time.Since(*meta.ScannedAt) > time.Minute {
		t.Fatalf("rescan clean = %+v, %v", meta, err)
	}
	var fresh bool
	if err := e.pool.QueryRow(ctx, `SELECT scanned_at > now() - interval '1 minute' FROM job.attachments WHERE id = $1`, a.ID).Scan(&fresh); err != nil || !fresh {
		t.Fatalf("scanned_at not refreshed: %v", err)
	}
}

func TestAttachment_ClosedJobContent_OwnerOnly(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.upload(c, jobID, "brief.png", pngData)
	if _, err := e.jobs.Close(ctx, c, jobID, "hired"); err != nil {
		t.Fatal(err)
	}
	for name, v := range map[string]*Viewer{"owner": &c, "moderator": ptr(modViewer())} {
		if _, data, err := e.att.Content(ctx, v, jobID, a.ID); err != nil || !bytes.Equal(data, pngData) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	for name, v := range map[string]*Viewer{"freelancer": ptr(freelancerViewer()), "guest": nil} {
		if _, _, err := e.att.Content(ctx, v, jobID, a.ID); !errors.Is(err, ErrNotFound) {
			t.Fatalf("%s err = %v, want ErrNotFound", name, err)
		}
	}
	if _, _, err := e.att.Content(ctx, &c, uuid.New(), a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("wrong job err = %v, want ErrNotFound", err)
	}
}

func TestAttachment_ConcurrentComplete_OneVerdict(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	// Every other scan says infected: whichever Complete commits first decides
	// for all, and a sealed copy may exist only when that verdict is clean.
	e.sc.seq = []filescan.Result{{Infected: true, Signature: "Win.Test.Race"}, {}}
	const n = 4
	for round := 0; round < 6; round++ {
		c := clientViewer() // fresh account each round: a rejected round is a strike
		jobID := e.draft(c, validInput(tagOf()))
		a := e.submit(c, jobID, "brief.png", pngData)
		e.sc.arrived, e.sc.release = make(chan struct{}), make(chan struct{})
		type result struct {
			a   *entity.Attachment
			err error
		}
		results := make(chan result, n)
		for i := 0; i < n; i++ {
			go func() {
				got, err := e.att.Complete(ctx, c, jobID, a.ID)
				results <- result{got, err}
			}()
		}
		for i := 0; i < n; i++ { // all n read the row as pending before any may finish
			select {
			case <-e.sc.arrived:
			case <-time.After(10 * time.Second):
				t.Fatalf("round %d: only %d of %d Complete calls reached the scanner", round, i, n)
			}
		}
		close(e.sc.release)
		var status string
		for i := 0; i < n; i++ {
			r := <-results
			if r.err != nil {
				t.Fatalf("round %d: %v", round, r.err)
			}
			if i == 0 {
				status = r.a.ScanStatus
			} else if r.a.ScanStatus != status {
				t.Fatalf("round %d: calls disagree: %s vs %s", round, r.a.ScanStatus, status)
			}
		}
		if stored, _, _ := e.state(a.ID); stored != status || stored == "pending" {
			t.Fatalf("round %d: row %s, calls returned %s", round, stored, status)
		}
		if sealed := e.has("att", a.StorageKey); sealed != (status == "clean") || e.has("stg", a.StorageKey) {
			t.Fatalf("round %d: status %s with sealed copy %v (staging left %v)", round, status, sealed, e.has("stg", a.StorageKey))
		}
	}
}

func TestAttachment_StagingCleanedByConcurrentComplete_ReturnsResult(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.submit(c, jobID, "brief.png", pngData)
	fired := false
	// Another Complete finishes, and removes staging, after this one read the row as pending.
	e.blob.onGet = func() {
		if !fired {
			fired = true
			if _, err := e.att.Complete(ctx, c, jobID, a.ID); err != nil {
				t.Errorf("inner complete: %v", err)
			}
		}
	}
	if got, err := e.att.Complete(ctx, c, jobID, a.ID); err != nil || got.ScanStatus != "clean" {
		t.Fatalf("complete = %+v, %v; want the finished result, not ErrUploadMismatch", got, err)
	}
}

func TestAttachment_RescanRejections_NotStrikes(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	ids := []uuid.UUID{e.upload(c, jobID, "a.png", pngData).ID, e.upload(c, jobID, "b.png", pngData).ID}
	// Both were uploaded and passed 8 days ago; the signatures changed since.
	if _, err := e.pool.Exec(ctx, `UPDATE job.attachments SET created_at = created_at - interval '8 days',
		scanned_at = scanned_at - interval '8 days' WHERE id = ANY($1)`, ids); err != nil {
		t.Fatal(err)
	}
	e.sc.set(filescan.Result{Infected: true, Signature: "Win.Trojan.NewSig-2"}, nil)
	for _, id := range ids {
		if _, _, err := e.att.Content(ctx, nil, jobID, id); !errors.Is(err, ErrNotFound) {
			t.Fatalf("content err = %v, want ErrNotFound", err)
		}
	}
	var stamped int
	if err := e.pool.QueryRow(ctx, `SELECT count(*) FROM job.attachments WHERE id = ANY($1) AND scan_status = 'rejected'
		AND reject_reason = 'infected' AND scanned_at > now() - interval '1 minute'`, ids).Scan(&stamped); err != nil || stamped != 2 {
		t.Fatalf("rescan rejections stamped = %d, %v; want 2 rejected/infected with scanned_at = now", stamped, err)
	}
	// Two rescan verdicts are not two strikes: only upload-time verdicts count.
	e.sc.set(filescan.Result{}, nil)
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("c.png", pngData)); err != nil {
		t.Fatalf("Submit after rescan rejections: %v", err)
	}
	if _, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf())); err != nil {
		t.Fatalf("CreateDraft after rescan rejections: %v", err)
	}
}

func TestAttachment_RemovedDuringComplete_NotFound(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.submit(c, jobID, "brief.png", pngData)
	fired := false
	// The owner removes the file after this Complete read it as pending.
	e.blob.onGet = func() {
		if !fired {
			fired = true
			if err := e.att.Remove(ctx, c, jobID, a.ID); err != nil {
				t.Errorf("remove: %v", err)
			}
		}
	}
	if _, err := e.att.Complete(ctx, c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("complete err = %v, want ErrNotFound (not ErrUploadMismatch)", err)
	}
}

func TestAttachment_StaleRescanSizeLimit_RejectedSize(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.upload(c, jobID, "brief.png", pngData)
	if _, err := e.pool.Exec(ctx, `UPDATE job.attachments SET scanned_at = now() - interval '8 days' WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	e.sc.set(filescan.Result{}, filescan.ErrSizeLimit) // clamd's limit shrank below the stored file
	if _, _, err := e.att.Content(ctx, nil, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("content err = %v, want ErrNotFound", err)
	}
	if status, reason, _ := e.state(a.ID); status != "rejected" || reason != "size" || e.has("att", a.StorageKey) {
		t.Fatalf("row = %s/%s, sealed copy left %v; want rejected/size and no copy", status, reason, e.has("att", a.StorageKey))
	}
}

func TestAttachment_DropWithCanceledContext_StillRemoves(t *testing.T) {
	blob := &fakeBlob{objs: map[string][]byte{"att/k": {1}}}
	u := NewAttachmentUsecase(nil, blob, &fakeScanner{}, attSettings())
	ctx, cancel := context.WithCancel(context.Background())
	cancel() // the client hung up after the verdict was committed
	u.drop(ctx, "att", &entity.Attachment{StorageKey: "k"})
	if _, left := blob.objs["att/k"]; left {
		t.Fatal("cleanup must not depend on the request context")
	}
}
