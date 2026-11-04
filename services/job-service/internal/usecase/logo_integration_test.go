package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Job logo and image moderation (ADR-035, plan 2026-11-02-anh-job-tai-san Task 5).

func solid(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := range img.Pix {
		img.Pix[i] = 200
	}
	img.Set(0, 0, color.RGBA{10, 20, 30, 255})
	return img
}

func encodePNG(w, h int) []byte {
	var buf bytes.Buffer
	if err := png.Encode(&buf, solid(w, h)); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

func encodeJPEG(w, h int) []byte {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, solid(w, h), nil); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

func logoReq(name string, data []byte) AttachmentRequest {
	r := fileReq(name, data)
	r.Purpose = purposeLogo
	return r
}

// submitLogo declares a logo and PUTs it to staging; completeLogo also completes it.
func (e *attEnv) submitLogo(v Viewer, jobID uuid.UUID, name string, data []byte) *entity.Attachment {
	e.t.Helper()
	up, err := e.att.Submit(context.Background(), v, jobID, logoReq(name, data))
	if err != nil {
		e.t.Fatalf("Submit logo: %v", err)
	}
	_ = e.blob.Put(context.Background(), "stg", up.Attachment.StorageKey, data)
	return up.Attachment
}

func (e *attEnv) completeLogo(v Viewer, jobID uuid.UUID, data []byte) *entity.Attachment {
	e.t.Helper()
	name := "logo.png"
	if bytes.HasPrefix(data, []byte{0xFF, 0xD8}) {
		name = "logo.jpg" // Inspect matches the name against the content
	}
	a := e.submitLogo(v, jobID, name, data)
	got, err := e.att.Complete(context.Background(), v, jobID, a.ID)
	if err != nil {
		e.t.Fatalf("Complete logo: %v", err)
	}
	return got
}

// completeImage submits and completes a brief image without approving it (upload approves).
func (e *attEnv) completeImage(v Viewer, jobID uuid.UUID, name string, data []byte) *entity.Attachment {
	e.t.Helper()
	a := e.submit(v, jobID, name, data)
	got, err := e.att.Complete(context.Background(), v, jobID, a.ID)
	if err != nil {
		e.t.Fatalf("Complete %s: %v", name, err)
	}
	return got
}

func (e *attEnv) moderate(jobID, id uuid.UUID, verdict string) {
	e.t.Helper()
	if err := e.att.ApplyModeration(context.Background(), jobID, id, verdict); err != nil {
		e.t.Fatalf("ApplyModeration %s: %v", verdict, err)
	}
}

// moderateEvents lists the image.moderate payloads of one file, in insert order.
func (e *attEnv) moderateEvents(id uuid.UUID) []map[string]any {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT exchange, payload::text FROM job.outbox
		WHERE routing_key = 'image.moderate' AND payload->>'ref_id' = $1 ORDER BY seq`, id.String())
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	var out []map[string]any
	for rows.Next() {
		var exchange, raw string
		var m map[string]any
		if err := rows.Scan(&exchange, &raw); err != nil {
			e.t.Fatal(err)
		}
		if exchange != "fdasmart.events" {
			e.t.Fatalf("exchange = %q", exchange)
		}
		if err := json.Unmarshal([]byte(raw), &m); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, m)
	}
	return out
}

func (e *attEnv) moderation(id uuid.UUID) string {
	e.t.Helper()
	var m string
	if err := e.pool.QueryRow(context.Background(), `SELECT coalesce(moderation,'') FROM job.attachments WHERE id = $1`, id).Scan(&m); err != nil {
		e.t.Fatal(err)
	}
	return m
}

func (e *attEnv) logoID(jobID uuid.UUID) *uuid.UUID {
	e.t.Helper()
	var id *uuid.UUID
	if err := e.pool.QueryRow(context.Background(), `SELECT logo_id FROM job.jobs WHERE id = $1`, jobID).Scan(&id); err != nil {
		e.t.Fatal(err)
	}
	return id
}

func (e *attEnv) sealed(key string) []byte {
	e.t.Helper()
	raw, err := e.blob.Get(context.Background(), "att", key, 1<<30)
	if err != nil {
		e.t.Fatalf("sealed %s: %v", key, err)
	}
	data, err := crypto.Open(testKey, raw)
	if err != nil {
		e.t.Fatal(err)
	}
	return data
}

// approvedLogo opens a public job with an approved logo.
func (e *attEnv) approvedLogo(c Viewer, in JobInput) (uuid.UUID, *entity.Attachment) {
	e.t.Helper()
	jobID := e.open(c, in)
	a := e.completeLogo(c, jobID, encodeJPEG(600, 400))
	e.moderate(jobID, a.ID, "safe")
	return jobID, a
}

func logoSettings() AttachmentSettings {
	cfg := attSettings()
	cfg.MaxBytes = 50 << 20
	return cfg
}

func TestAttachmentSubmit_LogoPDF_ValidationError(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	_, err := e.att.Submit(ctx, c, jobID, logoReq("logo.pdf", ndaPDF))
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["filename"] == "" {
		t.Fatalf("logo.pdf err = %v, want a filename validation error", err)
	}
}

func TestAttachmentSubmit_Logo3MB_ValidationError(t *testing.T) {
	e, ctx := newAttEnv(t, logoSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	req := logoReq("logo.png", pngData)
	req.Size = 3 << 20
	_, err := e.att.Submit(ctx, c, jobID, req)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["size"] == "" {
		t.Fatalf("3MB logo err = %v, want a size validation error", err)
	}
	req.Size = 3 << 20
	req.Purpose = ""
	if _, err := e.att.Submit(ctx, c, jobID, req); err != nil {
		t.Fatalf("3MB brief file: %v", err)
	}
}

func TestAttachmentSubmit_Logo_NotCountedTowardFileLimit(t *testing.T) {
	cfg := attSettings()
	cfg.MaxFiles = 1
	e, ctx := newAttEnv(t, cfg), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	e.upload(c, jobID, "brief.pdf", ndaPDF)
	if _, err := e.att.Submit(ctx, c, jobID, logoReq("logo.png", pngData)); err != nil {
		t.Fatalf("logo at the file limit: %v", err)
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("more.pdf", ndaPDF)); !errors.Is(err, ErrAttachmentLimit) {
		t.Fatalf("second brief file err = %v, want ErrAttachmentLimit", err)
	}
}

func TestAttachmentComplete_Logo_StoredAsPNGPendingAndEnqueuesModerate(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.completeLogo(c, jobID, encodeJPEG(600, 400))
	if a.ScanStatus != "clean" || a.Moderation != "pending" || a.MimeType != "image/png" || a.Purpose != "logo" {
		t.Fatalf("logo = %+v", a)
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(e.sealed(a.StorageKey)))
	if err != nil || format != "png" || cfg.Width != 256 || cfg.Height > 256 {
		t.Fatalf("sealed logo = %v %s %dx%d, want a PNG fitting 256x256", err, format, cfg.Width, cfg.Height)
	}
	if !e.has("stg", "moderation/"+a.ID.String()+".jpg") || e.has("stg", a.StorageKey) {
		t.Fatal("want the moderation copy in staging and the upload gone")
	}
	evs := e.moderateEvents(a.ID)
	if len(evs) != 1 {
		t.Fatalf("image.moderate events = %d, want 1", len(evs))
	}
	ev := evs[0]
	if ev["kind"] != "job" || ev["parent_id"] != jobID.String() || ev["event_id"] == "" || ev["occurred_at"] == "" ||
		!bytes.Contains([]byte(ev["image_url"].(string)), []byte("/stg/moderation/"+a.ID.String()+".jpg")) {
		t.Fatalf("event = %v", ev)
	}
	if e.logoID(jobID) != nil {
		t.Fatal("logo_id set before moderation")
	}
	if _, _, err := e.att.Logo(context.Background(), jobID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("pending logo err = %v, want ErrNotFound", err)
	}
}

func TestAttachmentComplete_BriefImage_PendingAndHiddenFromFreelancer(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c, f := clientViewer(), freelancerViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.completeImage(c, jobID, "mock.png", pngData)
	if a.ScanStatus != "clean" || a.Moderation != "pending" || a.MimeType != "image/png" {
		t.Fatalf("brief image = %+v", a)
	}
	if !bytes.Equal(e.sealed(a.StorageKey), pngData) {
		t.Fatal("a brief image must keep its original bytes")
	}
	if len(e.moderateEvents(a.ID)) != 1 {
		t.Fatal("want one image.moderate")
	}
	if got := e.visible(&f, jobID); len(got) != 0 {
		t.Fatalf("freelancer sees %v, want nothing while pending", got)
	}
	if got := e.visible(nil, jobID); len(got) != 0 {
		t.Fatalf("guest sees %v", got)
	}
	if got := e.visible(&c, jobID); len(got) != 1 || got[0] != a.ID {
		t.Fatalf("owner sees %v", got)
	}
	e.moderate(jobID, a.ID, "safe")
	if got := e.visible(&f, jobID); len(got) != 1 || got[0] != a.ID {
		t.Fatalf("freelancer sees %v after approval", got)
	}
}

func TestAttachmentComplete_BriefPDF_NoModeration(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c, f := clientViewer(), freelancerViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.completeImage(c, jobID, "brief.pdf", ndaPDF)
	if a.ScanStatus != "clean" || a.Moderation != "" || len(e.moderateEvents(a.ID)) != 0 {
		t.Fatalf("pdf = %+v", a)
	}
	if got := e.visible(&f, jobID); len(got) != 1 {
		t.Fatalf("freelancer sees %v", got)
	}
}

func TestApplyModeration_SafeLogo_SetOnJob(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID, a := e.approvedLogo(c, validInput(tagOf()))
	if id := e.logoID(jobID); id == nil || *id != a.ID {
		t.Fatalf("logo_id = %v, want %s", id, a.ID)
	}
	if e.moderation(a.ID) != "approved" || e.has("stg", "moderation/"+a.ID.String()+".jpg") {
		t.Fatal("want approved and the moderation copy gone")
	}
	if got := e.get(c, jobID); got.LogoID == nil || *got.LogoID != a.ID {
		t.Fatalf("owner view logo_id = %v", got.LogoID)
	}
}

func TestApplyModeration_SecondLogoApproved_ReplacesAndSoftDeletesOld(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID, first := e.approvedLogo(c, validInput(tagOf()))
	second := e.completeLogo(c, jobID, encodePNG(300, 300))
	if id := e.logoID(jobID); *id != first.ID {
		t.Fatal("a pending logo must not replace the approved one")
	}
	e.moderate(jobID, second.ID, "safe")
	if id := e.logoID(jobID); id == nil || *id != second.ID {
		t.Fatalf("logo_id = %v, want the second", id)
	}
	if _, _, deleted := e.state(first.ID); !deleted || e.has("att", first.StorageKey) {
		t.Fatal("the replaced logo must be removed with its bytes")
	}
}

func TestApplyModeration_NSFWBriefImage_RejectedInappropriateNoStrike(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	var last *entity.Attachment
	for range 3 { // StrikeLimit is 2: three rejections would block a strike-counted account
		last = e.completeImage(c, jobID, "bad.png", pngData)
		e.moderate(jobID, last.ID, "nsfw")
	}
	status, reason, deleted := e.state(last.ID)
	if status != "rejected" || reason != "inappropriate" || deleted || e.moderation(last.ID) != "rejected" {
		t.Fatalf("state = %s %s %v %s", status, reason, deleted, e.moderation(last.ID))
	}
	if e.has("att", last.StorageKey) || e.has("stg", "moderation/"+last.ID.String()+".jpg") {
		t.Fatal("rejected image bytes must be gone")
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("next.pdf", ndaPDF)); err != nil {
		t.Fatalf("after three inappropriate images: %v, want no posting block", err)
	}
	if _, _, err := e.att.Content(ctx, &c, jobID, last.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("owner content of a rejected image err = %v, want ErrNotFound", err)
	}
}

func TestApplyModeration_Error_StaysPending(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.completeLogo(c, jobID, encodePNG(100, 100))
	e.moderate(jobID, a.ID, "error")
	if e.moderation(a.ID) != "pending" || e.logoID(jobID) != nil || !e.has("stg", "moderation/"+a.ID.String()+".jpg") {
		t.Fatal("an error verdict must change nothing")
	}
	if err := e.att.ApplyModeration(context.Background(), jobID, a.ID, "maybe"); err == nil {
		t.Fatal("an unknown verdict must be an error")
	}
}

func TestApplyModeration_SecondResult_NoChange(t *testing.T) {
	e := newAttEnv(t, attSettings())
	c := clientViewer()
	jobID, a := e.approvedLogo(c, validInput(tagOf()))
	e.moderate(jobID, a.ID, "nsfw") // a late or redelivered verdict
	if status, _, _ := e.state(a.ID); status != "clean" || e.moderation(a.ID) != "approved" {
		t.Fatal("a second verdict must not change an approved logo")
	}
	e.moderate(jobID, uuid.New(), "safe") // a removed or unknown file: acknowledged
	e.moderate(uuid.New(), a.ID, "safe")
}

func TestSweepPending_StaleAttachment_Republished(t *testing.T) {
	cfg := attSettings()
	cfg.ModerationRetryAfter = 5 * time.Minute
	e, ctx := newAttEnv(t, cfg), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.completeImage(c, jobID, "mock.png", encodePNG(800, 600))
	if n, err := e.att.SweepPending(ctx, time.Now()); err != nil || len(e.moderateEvents(a.ID)) != 1 {
		t.Fatalf("fresh request swept: %d %v", n, err)
	}
	thumb := "moderation/" + a.ID.String() + ".jpg"
	_ = e.blob.Remove(ctx, "stg", thumb) // the staging bucket expired it
	later := time.Now().Add(6 * time.Minute).UTC().Truncate(time.Microsecond)
	n, err := e.att.SweepPending(ctx, later)
	if err != nil || n < 1 {
		t.Fatalf("sweep = %d %v", n, err)
	}
	if evs := e.moderateEvents(a.ID); len(evs) != 2 || evs[1]["event_id"] == evs[0]["event_id"] {
		t.Fatalf("events = %v, want a second, new request", evs)
	}
	if !e.has("stg", thumb) {
		t.Fatal("the sweep must restore an expired moderation copy")
	}
	var at time.Time
	if err := e.pool.QueryRow(ctx, `SELECT moderation_requested_at FROM job.attachments WHERE id = $1`, a.ID).Scan(&at); err != nil || !at.Equal(later) {
		t.Fatalf("requested_at = %v %v, want %v", at, err, later)
	}
}

func TestAttachmentContent_PendingImage_NotFoundForFreelancerButOwnerCanRead(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c, f := clientViewer(), freelancerViewer()
	jobID := e.open(c, validInput(tagOf()))
	a := e.completeImage(c, jobID, "mock.png", pngData)
	if _, _, err := e.att.Content(ctx, &f, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("freelancer err = %v, want ErrNotFound", err)
	}
	if _, _, err := e.att.Content(ctx, nil, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("guest err = %v, want ErrNotFound", err)
	}
	if _, data, err := e.att.Content(ctx, &c, jobID, a.ID); err != nil || !bytes.Equal(data, pngData) {
		t.Fatalf("owner = %v", err)
	}
}

func TestAttachmentComplete_LogoUndecodable_RejectedNoStrike(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.open(c, validInput(tagOf()))
	broken := append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, 64)...)
	for range 3 {
		a := e.completeLogo(c, jobID, broken)
		if a.ScanStatus != "rejected" || a.RejectReason != "type_mismatch" || a.Moderation != "" ||
			e.has("att", a.StorageKey) || len(e.moderateEvents(a.ID)) != 0 {
			t.Fatalf("broken logo = %+v", a)
		}
	}
	brief := e.completeImage(c, jobID, "broken.png", broken)
	if brief.RejectReason != "type_mismatch" {
		t.Fatalf("broken brief image = %+v", brief)
	}
	if _, err := e.att.Submit(ctx, c, jobID, fileReq("next.pdf", ndaPDF)); err != nil {
		t.Fatalf("after undecodable images: %v, want no posting block", err)
	}
}

func TestAttachmentRemove_CurrentLogo_ClearsLogoID(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID, a := e.approvedLogo(c, validInput(tagOf()))
	if err := e.att.Remove(ctx, c, jobID, a.ID); err != nil {
		t.Fatal(err)
	}
	if e.logoID(jobID) != nil || e.has("att", a.StorageKey) {
		t.Fatal("removing the current logo must clear logo_id and its bytes")
	}
	pending := e.completeLogo(c, jobID, encodePNG(64, 64))
	if err := e.att.Remove(ctx, c, jobID, pending.ID); err != nil || e.has("stg", "moderation/"+pending.ID.String()+".jpg") {
		t.Fatalf("removing a pending logo: %v (moderation copy must go too)", err)
	}
	e.moderate(jobID, pending.ID, "safe") // its late verdict
	if e.logoID(jobID) != nil {
		t.Fatal("a removed logo's verdict must not set logo_id")
	}
}

func TestJobLogo_PublicJob_ServedToGuest(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	jobID, a := e.approvedLogo(clientViewer(), validInput(tagOf()))
	got, data, err := e.att.Logo(ctx, jobID)
	if err != nil || got.ID != a.ID {
		t.Fatalf("Logo = %v %v", got, err)
	}
	if _, format, err := image.DecodeConfig(bytes.NewReader(data)); err != nil || format != "png" {
		t.Fatalf("logo bytes: %v %s", err, format)
	}
	if v := e.visible(nil, jobID); len(v) != 0 {
		t.Fatalf("a logo must not be listed with the brief files: %v", v)
	}
	if got, err := e.jobs.Get(ctx, nil, jobID); err != nil || got.Job.LogoID == nil || *got.Job.LogoID != a.ID {
		t.Fatalf("guest view logo_id = %v %v", got, err)
	}
}

func TestJobLogo_AnonymousOrNDAJob_NotFound(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	for _, vis := range []string{"anonymous", "nda"} {
		in := validInput(tagOf())
		if vis == "nda" {
			in = ndaInput(tagOf())
		} else {
			in.Visibility = vis
		}
		jobID := e.open(c, in)
		a := e.completeLogo(c, jobID, encodePNG(64, 64))
		e.moderate(jobID, a.ID, "safe")
		if id := e.logoID(jobID); id == nil || *id != a.ID {
			t.Fatalf("%s: logo_id column = %v", vis, id)
		}
		if _, _, err := e.att.Logo(ctx, jobID); !errors.Is(err, ErrNotFound) {
			t.Fatalf("%s: Logo err = %v, want ErrNotFound", vis, err)
		}
		f := freelancerViewer()
		for name, v := range map[string]*Viewer{"guest": nil, "freelancer": &f, "owner": &c} {
			got, err := e.jobs.Get(ctx, v, jobID)
			if err != nil {
				t.Fatalf("%s %s: %v", vis, name, err)
			}
			if got.Job.LogoID != nil {
				t.Fatalf("%s: %s sees logo_id", vis, name)
			}
		}
	}
}

func TestJobView_NDAJob_LogoIDOmittedEvenForOwner(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID, a := e.approvedLogo(c, validInput(tagOf()))
	// The owner turns the job confidential afterwards: the stored logo stays but is no longer shown.
	if _, err := e.pool.Exec(ctx, `UPDATE job.jobs SET visibility = 'anonymous' WHERE id = $1`, jobID); err != nil {
		t.Fatal(err)
	}
	got, err := e.jobs.Get(ctx, &c, jobID)
	if err != nil || got.Job.LogoID != nil {
		t.Fatalf("owner view logo_id = %v %v", got.Job.LogoID, err)
	}
	mine, err := e.jobs.ListMine(ctx, c, "", "")
	if err != nil || len(mine.Items) != 1 || mine.Items[0].Job.LogoID != nil {
		t.Fatalf("ListMine = %v", err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE job.jobs SET visibility = 'public' WHERE id = $1`, jobID); err != nil {
		t.Fatal(err)
	}
	if got := e.get(c, jobID); got.LogoID == nil || *got.LogoID != a.ID {
		t.Fatal("back to public: the logo shows again")
	}
}

func TestListOpen_AnonymousJob_NoLogoID(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	tag := tagOf()
	pub, a := e.approvedLogo(c, validInput(tag))
	anon := validInput(tag)
	anon.Visibility = "anonymous"
	anonID, _ := e.approvedLogo(c, anon)
	page, err := e.jobs.ListOpen(ctx, OpenFilter{Skills: []string{tag}})
	if err != nil {
		t.Fatal(err)
	}
	seen := map[uuid.UUID]*uuid.UUID{}
	for _, it := range page.Items {
		seen[it.Job.ID] = it.Job.LogoID
	}
	if id, ok := seen[pub]; !ok || id == nil || *id != a.ID {
		t.Fatalf("public job logo_id = %v", id)
	}
	if id, ok := seen[anonID]; !ok || id != nil {
		t.Fatalf("anonymous job logo_id = %v (listed %v)", id, ok)
	}
}

func TestJobAttachments_LogoNotListedWithBriefFiles(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	brief := e.upload(c, jobID, "brief.pdf", ndaPDF)
	logo := e.completeLogo(c, jobID, encodePNG(64, 64))
	got, err := e.jobs.Get(ctx, &c, jobID)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Attachments) != 1 || got.Attachments[0].ID != brief.ID {
		t.Fatalf("attachments = %v, want only the brief file", got.Attachments)
	}
	if got.Logo == nil || got.Logo.ID != logo.ID || got.Logo.Moderation != "pending" {
		t.Fatalf("owner logo = %+v, want the pending logo", got.Logo)
	}
	f := freelancerViewer()
	if _, err := e.publish(ctx, c, jobID); err != nil {
		t.Fatal(err)
	}
	if fv, err := e.jobs.Get(ctx, &f, jobID); err != nil || fv.Logo != nil {
		t.Fatalf("freelancer logo = %+v %v, want none", fv.Logo, err)
	}
}

func TestLogoMigration_DownWithLogos_Refused(t *testing.T) {
	pool := migratedDB(t, 14)
	ctx := context.Background()
	if err := runMigration(pool, 14, "down"); err != nil {
		t.Fatalf("0014 down without logos: %v", err)
	}
	if err := runMigration(pool, 14, "up"); err != nil {
		t.Fatal(err)
	}
	store := repository.NewStore(pool)
	jobs := NewJobUsecase(store, JobSettings{JobsPerDay: 10, StrikeLimit: 2, StrikeWindow: time.Hour, RescanAfter: time.Hour})
	c := clientViewer()
	j, err := jobs.CreateDraft(ctx, c, validInput(tagOf()))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO job.attachments (id, job_id, uploaded_by, filename, size_bytes, content_hash,
		scan_status, storage_key, created_at, purpose, moderation) VALUES ($1,$2,$3,'logo.png',10,'\x01','clean','k',now(),'logo','approved')`,
		uuid.New(), j.ID, c.AccountID); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(pool, 14, "down"); err == nil {
		t.Fatal("0014 down with a logo: want a refusal")
	}
}
