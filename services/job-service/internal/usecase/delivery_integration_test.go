package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Deliveries and acceptance (docs/planning/delivery-milestone, Phase 1).

type deliveryEnv struct {
	*contractEnv
	att  *AttachmentUsecase
	blob *fakeBlob
}

func newDeliveryEnv(t *testing.T) *deliveryEnv {
	e := newContractEnv(t)
	blob := &fakeBlob{objs: map[string][]byte{}}
	return &deliveryEnv{contractEnv: e, blob: blob,
		att: NewAttachmentUsecase(repository.NewStore(e.pool), blob, &fakeScanner{}, attSettings())}
}

// at moves both usecases' clock by d from the real time.
func (e *deliveryEnv) at(d time.Duration) {
	now := func() time.Time { return time.Now().UTC().Truncate(time.Microsecond).Add(d) }
	e.cons.now, e.att.now = now, now
}

// hiredWith is a contract both sides signed with n milestones of 3 review days and maxRev revisions each.
func (e *deliveryEnv) hiredWith(n, maxRev int) (c, f Viewer, jobID, id uuid.UUID) {
	e.t.Helper()
	ctx := context.Background()
	c, f, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	in := termsOfView(cv)
	first := in.Milestones[0]
	in.Milestones = nil
	for i := range n {
		in.Milestones = append(in.Milestones, MilestoneInput{Title: fmt.Sprintf("Giai đoạn %d", i+1),
			AmountVND: first.AmountVND, DueDate: first.DueDate, ReviewDays: 3, MaxRevisions: maxRev})
	}
	id = cv.Contract.ID
	if _, err := e.cons.Update(ctx, c, id, in); err != nil {
		e.t.Fatalf("Update: %v", err)
	}
	if _, err := e.cons.SetParty(ctx, c, id, clientParty); err != nil {
		e.t.Fatalf("SetParty client: %v", err)
	}
	if _, err := e.cons.Send(ctx, c, id); err != nil {
		e.t.Fatalf("Send: %v", err)
	}
	cv, err := e.cons.SetParty(ctx, f, id, freelancerParty)
	if err != nil {
		e.t.Fatalf("SetParty freelancer: %v", err)
	}
	for _, v := range []Viewer{c, f} {
		if _, err := e.sign(v, cv); err != nil {
			e.t.Fatalf("sign: %v", err)
		}
	}
	return c, f, jobID, id
}

// withAutoAccept switches the contract to a test template that has an auto-accept clause (D2b); no real
// template has one (contract-v1 never does).
func (e *deliveryEnv) withAutoAccept(id uuid.UUID) {
	e.t.Helper()
	templateCaps["test-auto-accept"] = templateCap{AutoAccept: true}
	e.t.Cleanup(func() { delete(templateCaps, "test-auto-accept") })
	if _, err := e.pool.Exec(context.Background(), `UPDATE job.contracts SET template = 'test-auto-accept' WHERE id = $1`, id); err != nil {
		e.t.Fatal(err)
	}
}

// file uploads, completes and (for an image) approves one delivery file.
func (e *deliveryEnv) file(f Viewer, id uuid.UUID, seq int, name string, data []byte) *entity.Attachment {
	e.t.Helper()
	ctx := context.Background()
	up, err := e.att.SubmitDeliveryFile(ctx, f, id, seq, fileReq(name, data))
	if err != nil {
		e.t.Fatalf("SubmitDeliveryFile %s: %v", name, err)
	}
	_ = e.blob.Put(ctx, "stg", up.Attachment.StorageKey, data)
	a, err := e.att.CompleteDeliveryFile(ctx, f, id, seq, up.Attachment.ID)
	if err != nil {
		e.t.Fatalf("CompleteDeliveryFile %s: %v", name, err)
	}
	if a.Moderation == moderationPending {
		if err := e.att.ApplyModeration(ctx, a.JobID, a.ID, "safe"); err != nil {
			e.t.Fatal(err)
		}
		a.Moderation = moderationApproved
	}
	return a
}

func (e *deliveryEnv) deliver(f Viewer, id uuid.UUID, seq int, files ...*entity.Attachment) *ContractView {
	e.t.Helper()
	in := DeliveryInput{Note: "Bàn giao giai đoạn", Links: []string{"https://figma.com/file/abc"}}
	for _, a := range files {
		in.FileIDs = append(in.FileIDs, a.ID)
	}
	cv, err := e.cons.Deliver(context.Background(), f, id, seq, in)
	if err != nil {
		e.t.Fatalf("Deliver: %v", err)
	}
	return cv
}

func milestoneOf(cv *ContractView, seq int) MilestoneDelivery {
	md, _ := stateOf(cv.Deliveries.Milestones, seq)
	return md
}

func (e *deliveryEnv) downloads(fileID uuid.UUID) (n int, reason string) {
	e.t.Helper()
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*), coalesce(max(reason_code),'') FROM job.access_log
		WHERE attachment_id = $1 AND action = 'download_delivery'`, fileID).Scan(&n, &reason); err != nil {
		e.t.Fatal(err)
	}
	return n, reason
}

func pgCode(err error) string {
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		return pe.Code
	}
	return ""
}

func TestDelivery_SubmitAccept_CompletedWithEventsSchemaTwo(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.hiredWith(1, 1)
	a := e.file(f, id, 1, "report.pdf", ndaPDF)
	cv := e.deliver(f, id, 1, a)
	md := milestoneOf(cv, 1)
	if md.State != milestoneInReview || len(md.Deliveries) != 1 || len(md.Deliveries[0].Files) != 1 || md.ReviewDueAt == nil ||
		!md.ReviewOpen || md.ReviewOverdue || len(cv.Deliveries.PendingFiles) != 0 || cv.Deliveries.AutoAccept {
		t.Fatalf("after deliver: %+v", md)
	}
	sub := e.outbox(jobID, TopicDeliverySubmitted)
	if len(sub) != 1 || sub[0].Fields["schema_version"] != float64(2) || sub[0].Fields["delivery_version"] != float64(1) ||
		sub[0].Fields["milestone_seq"] != float64(1) {
		t.Fatalf("delivery_submitted = %+v", sub)
	}
	cv, err := e.cons.AcceptDelivery(ctx, c, id, md.Deliveries[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	if cv.Contract.Status != contractCompleted || cv.Contract.ClosedAt == nil || milestoneOf(cv, 1).State != milestoneAccepted {
		t.Fatalf("after accept: %+v %+v", cv.Contract, milestoneOf(cv, 1))
	}
	acc := e.outbox(jobID, TopicDeliveryAccepted)
	if len(acc) != 1 || acc[0].Fields["auto"] != false || acc[0].Fields["schema_version"] != float64(2) {
		t.Fatalf("delivery_accepted = %+v", acc)
	}
	done := e.outbox(jobID, TopicContractCompleted)
	if len(done) != 1 || done[0].Fields["schema_version"] != float64(2) || len(done[0].Fields["recipient_ids"].([]any)) != 2 {
		t.Fatalf("contract_completed = %+v", done)
	}
	if log := e.statusLog(id); log[len(log)-1] != "signed>completed:all_milestones_accepted" {
		t.Fatalf("status log = %v", log)
	}
	// the hired freelancer still reads the brief of a completed contract (HiredOn)
	if _, err := e.jobs.Get(ctx, &f, jobID); err != nil {
		t.Fatalf("freelancer reads job after completion: %v", err)
	}
	// anything else on a completed contract is refused
	if _, err := e.cons.Terminate(ctx, c, id, "personal", "xong việc"); !errors.Is(err, ErrContractCompleted) {
		t.Fatalf("terminate completed: %v", err)
	}
	if _, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("more.pdf", ndaPDF)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("upload on completed: %v", err)
	}
}

func TestDelivery_RevisionThenVersionTwo_ExhaustedOldVersionAndTwiceRefused(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.hiredWith(2, 1)
	v1 := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "v1.pdf", ndaPDF)), 1).Deliveries[0].ID
	if _, err := e.cons.RequestRevision(ctx, c, id, v1, "  ", nil); !errors.Is(err, ErrValidation) {
		t.Fatalf("empty reason: %v", err)
	}
	if _, err := e.cons.RequestRevision(ctx, f, id, v1, "sửa", nil); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer reviewing: %v", err)
	}
	cv, err := e.cons.RequestRevision(ctx, c, id, v1, "Sửa màu nút", nil)
	if err != nil {
		t.Fatal(err)
	}
	if md := milestoneOf(cv, 1); md.State != milestoneRevisionRequested || md.RevisionsUsed != 1 {
		t.Fatalf("after revision: %+v", md)
	}
	if ev := e.outbox(jobID, TopicDeliveryRevisionRequested); len(ev) != 1 {
		t.Fatalf("revision events = %d", len(ev))
	}
	if _, err := e.cons.AcceptDelivery(ctx, c, id, v1); !errors.Is(err, ErrAlreadyReviewed) {
		t.Fatalf("accept reviewed v1: %v", err)
	}
	cv = e.deliver(f, id, 1, e.file(f, id, 1, "v2.pdf", ndaPDF))
	md := milestoneOf(cv, 1)
	if md.State != milestoneInReview || len(md.Deliveries) != 2 || md.Deliveries[0].Version != 2 {
		t.Fatalf("after v2: %+v", md)
	}
	v2 := md.Deliveries[0].ID
	if _, err := e.cons.AcceptDelivery(ctx, c, id, v1); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("accept old version: %v", err)
	}
	if _, err := e.cons.RequestRevision(ctx, c, id, v2, "lại", nil); !errors.Is(err, ErrRevisionsExhausted) {
		t.Fatalf("second revision with max 1: %v", err)
	}
	if _, err := e.cons.AcceptDelivery(ctx, c, id, v2); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.AcceptDelivery(ctx, c, id, v2); !errors.Is(err, ErrAlreadyReviewed) {
		t.Fatalf("accept twice: %v", err)
	}
	got, _ := e.cons.Get(ctx, &c, id)
	if got.Contract.Status != contractSigned { // milestone 2 is still open
		t.Fatalf("status = %s", got.Contract.Status)
	}
}

func TestDelivery_Deliver_RefusedInputs(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(2, 0)
	good := e.file(f, id, 1, "a.pdf", ndaPDF)
	other := e.file(f, id, 2, "b.pdf", ndaPDF)
	up, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("pending.pdf", ndaPDF)) // never completed
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name  string
		v     Viewer
		seq   int
		in    DeliveryInput
		want  error
		field string
	}{
		{"nothing", f, 1, DeliveryInput{Note: "x"}, ErrValidation, "file_ids"},
		{"http link", f, 1, DeliveryInput{Note: "x", Links: []string{"http://a.com"}}, ErrValidation, "links[0]"},
		{"no note", f, 1, DeliveryInput{FileIDs: []uuid.UUID{good.ID}}, ErrValidation, "note"},
		{"other milestone's file", f, 1, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{other.ID}}, ErrValidation, "file_ids[0]"},
		{"still scanning", f, 1, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{up.Attachment.ID}}, ErrValidation, "file_ids[0]"},
		{"client", c, 1, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{good.ID}}, ErrForbidden, ""},
		{"stranger", freelancerViewer(), 1, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{good.ID}}, ErrNotFound, ""},
		{"no such milestone", f, 3, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{good.ID}}, ErrNotFound, ""},
	}
	for _, tc := range cases {
		_, err := e.cons.Deliver(ctx, tc.v, id, tc.seq, tc.in)
		if !errors.Is(err, tc.want) {
			t.Errorf("%s: %v, want %v", tc.name, err, tc.want)
			continue
		}
		var ve *ValidationError
		if tc.field != "" && (!errors.As(err, &ve) || ve.Fields[tc.field] == "") {
			t.Errorf("%s: fields %v, want %s", tc.name, err, tc.field)
		}
	}
	var n int
	_ = e.pool.QueryRow(ctx, `SELECT count(*) FROM job.deliveries WHERE contract_id = $1`, id).Scan(&n)
	if n != 0 {
		t.Fatalf("%d deliveries written by refused calls", n)
	}
	// a file goes into one submission only
	e.deliver(f, id, 1, good)
	if _, err := e.cons.Deliver(ctx, f, id, 2, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{other.ID, other.ID}}); !errors.Is(err, ErrValidation) {
		t.Fatalf("duplicate file ids: %v", err)
	}
	if _, err := e.cons.Deliver(ctx, f, id, 1, DeliveryInput{Note: "x", Links: []string{"https://a.com"}}); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("deliver while in review: %v", err)
	}
}

// D4: an image goes into a submission only once moderation approved it; pending or rejected never passes.
func TestDelivery_Deliver_ImageNotApproved_Refused(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, f, _, id := e.hiredWith(1, 0)
	image := func(name string) *entity.Attachment {
		data := encodePNG(8, 8)
		up, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq(name, data))
		if err != nil {
			t.Fatal(err)
		}
		_ = e.blob.Put(ctx, "stg", up.Attachment.StorageKey, data)
		a, err := e.att.CompleteDeliveryFile(ctx, f, id, 1, up.Attachment.ID)
		if err != nil || a.Moderation != moderationPending {
			t.Fatalf("%s: %v, moderation %q", name, err, a.Moderation)
		}
		return a
	}
	pending, rejected := image("pending.png"), image("rejected.png")
	if err := e.att.ApplyModeration(ctx, rejected.JobID, rejected.ID, "nsfw"); err != nil {
		t.Fatal(err)
	}
	for a, want := range map[*entity.Attachment]string{pending: "moderation_pending", rejected: "rejected"} {
		_, err := e.cons.Deliver(ctx, f, id, 1, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{a.ID}})
		var ve *ValidationError
		if !errors.As(err, &ve) || ve.Fields["file_ids[0]"] != want {
			t.Errorf("%s: %v, want file_ids[0]=%s", a.Filename, err, want)
		}
	}
	if err := e.att.ApplyModeration(ctx, pending.JobID, pending.ID, "safe"); err != nil {
		t.Fatal(err)
	}
	if ms := milestoneOf(e.deliver(f, id, 1, pending), 1); ms.State != milestoneInReview {
		t.Fatalf("approved image: state %s", ms.State)
	}
}

func TestDeliveryFile_Submit_ZipRefusedLimitAndRemove(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(1, 0)
	var ve *ValidationError
	if _, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("src.zip", ndaPDF)); !errors.As(err, &ve) || ve.Fields["filename"] == "" {
		t.Fatalf("zip: %v", err)
	}
	if _, err := e.att.SubmitDeliveryFile(ctx, c, id, 1, fileReq("a.pdf", ndaPDF)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("client upload: %v", err)
	}
	var ids []uuid.UUID
	for i := range maxDeliveryFiles {
		up, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq(fmt.Sprintf("f%d.pdf", i), ndaPDF))
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, up.Attachment.ID)
	}
	if _, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("x.pdf", ndaPDF)); !errors.Is(err, ErrAttachmentLimit) {
		t.Fatalf("over the limit: %v", err)
	}
	if err := e.att.RemoveDeliveryFile(ctx, c, id, 1, ids[0]); !errors.Is(err, ErrNotFound) {
		t.Fatalf("client removes: %v", err)
	}
	if err := e.att.RemoveDeliveryFile(ctx, f, id, 1, ids[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("x.pdf", ndaPDF)); err != nil {
		t.Fatalf("after a removal: %v", err)
	}
	for _, fid := range ids[1:] {
		if err := e.att.RemoveDeliveryFile(ctx, f, id, 1, fid); err != nil {
			t.Fatal(err)
		}
	}
	a := e.file(f, id, 1, "kept.pdf", ndaPDF)
	e.deliver(f, id, 1, a)
	if err := e.att.RemoveDeliveryFile(ctx, f, id, 1, a.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("remove a submitted file: %v", err)
	}
}

func TestDeliveryFile_BriefRoutes_NeverServeIt(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.hiredWith(1, 0)
	a := e.file(f, id, 1, "a.pdf", ndaPDF)
	e.deliver(f, id, 1, a)
	if _, _, err := e.att.Content(ctx, &c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("brief content: %v", err)
	}
	if err := e.att.Remove(ctx, c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("brief remove: %v", err)
	}
	if _, err := e.att.Complete(ctx, c, jobID, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("brief complete: %v", err)
	}
	if _, err := e.att.SubmitDeliveryFile(ctx, f, id, 1, fileReq("b.pdf", ndaPDF)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("upload while in review: %v", err)
	}
	jv, err := e.jobs.Get(ctx, &c, jobID)
	if err != nil {
		t.Fatal(err)
	}
	if slices.ContainsFunc(jv.Attachments, func(x entity.Attachment) bool { return x.ID == a.ID }) {
		t.Fatal("delivery file listed with the brief")
	}
}

func TestDeliveryFile_Content_PartiesAfterTerminate_ModeratorReason_Logged(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(2, 0)
	a := e.file(f, id, 1, "a.pdf", ndaPDF)
	img := e.file(f, id, 2, "shot.png", pngData) // approved, not submitted
	e.deliver(f, id, 1, a)
	if _, _, err := e.att.DeliveryFileContent(ctx, &c, id, 2, img.ID, "", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("client reads a file not submitted: %v", err)
	}
	if _, data, err := e.att.DeliveryFileContent(ctx, &f, id, 2, img.ID, "", ""); err != nil || len(data) == 0 {
		t.Fatalf("uploader reads own pending file: %v", err)
	}
	if _, err := e.cons.Terminate(ctx, c, id, "personal", "Dừng dự án"); err != nil {
		t.Fatal(err)
	}
	// D5: both parties still download after a termination
	for _, v := range []Viewer{c, f} {
		if _, data, err := e.att.DeliveryFileContent(ctx, &v, id, 1, a.ID, "", ""); err != nil || string(data) != string(ndaPDF) {
			t.Fatalf("party download after terminate: %v", err)
		}
	}
	if n, _ := e.downloads(a.ID); n != 1 { // the client's; the uploader's own reads are not logged
		t.Fatalf("logged downloads = %d, want 1", n)
	}
	m, s := modViewer(), freelancerViewer()
	if _, _, err := e.att.DeliveryFileContent(ctx, &s, id, 1, a.ID, "", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	for _, bad := range [][2]string{{"", ""}, {"curious", ""}, {"other", ""}} {
		if _, _, err := e.att.DeliveryFileContent(ctx, &m, id, 1, a.ID, bad[0], bad[1]); !errors.Is(err, ErrValidation) {
			t.Fatalf("moderator reason %q: %v", bad, err)
		}
	}
	if _, _, err := e.att.DeliveryFileContent(ctx, &m, id, 1, a.ID, "dispute_review", ""); err != nil {
		t.Fatalf("moderator with reason: %v", err)
	}
	if n, reason := e.downloads(a.ID); n != 2 || reason != "dispute_review" {
		t.Fatalf("logged = %d %q", n, reason)
	}
}

// X1-A: contract-v1 has no auto-accept clause, so the deadline is soft: the client may still decide after
// it and nothing is accepted by the system, not even by Terminate's catch-up.
func TestDelivery_ContractV1_AfterDeadline_ClientDecides_NoAutoAccept(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(2, 0)
	d1 := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0].ID
	e.deliver(f, id, 2, e.file(f, id, 2, "b.pdf", ndaPDF))
	e.at(30 * 24 * time.Hour)
	cv, err := e.cons.Get(ctx, &c, id)
	if err != nil {
		t.Fatal(err)
	}
	if md := milestoneOf(cv, 1); !md.ReviewOverdue || !md.ReviewOpen || cv.Deliveries.AutoAccept {
		t.Fatalf("overdue on contract-v1: %+v", md)
	}
	if _, err := e.cons.AcceptDelivery(ctx, c, id, d1); err != nil {
		t.Fatalf("accept after the deadline: %v", err)
	}
	if _, err := e.cons.Terminate(ctx, c, id, "personal", "Dừng"); err != nil {
		t.Fatalf("terminate: %v", err)
	}
	var auto int
	_ = e.pool.QueryRow(ctx, `SELECT count(*) FROM job.delivery_reviews WHERE contract_id = $1 AND decision = 'auto_accepted'`, id).Scan(&auto)
	if auto != 0 {
		t.Fatalf("%d auto-accepted on contract-v1", auto)
	}
}

// D1, D2b, D2c under a template with the clause: the deadline is hard, and Terminate first accepts what is
// overdue; when that accepts the last milestone the contract completes instead (CONTRACT_COMPLETED).
func TestDelivery_AutoAcceptTemplate_DeadlineHard_TerminateCompletes(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.hiredWith(1, 1)
	e.withAutoAccept(id)
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0].ID
	e.at(30 * 24 * time.Hour)
	if _, err := e.cons.AcceptDelivery(ctx, c, id, d); !errors.Is(err, ErrReviewWindowClosed) {
		t.Fatalf("accept after a hard deadline: %v", err)
	}
	if _, err := e.cons.RequestRevision(ctx, c, id, d, "sửa", nil); !errors.Is(err, ErrReviewWindowClosed) {
		t.Fatalf("revision after a hard deadline: %v", err)
	}
	if _, err := e.cons.Terminate(ctx, f, id, "personal", "Dừng"); !errors.Is(err, ErrContractCompleted) {
		t.Fatalf("terminate with the last milestone overdue: %v", err)
	}
	cv, err := e.cons.Get(ctx, &c, id)
	if err != nil {
		t.Fatal(err)
	}
	if cv.Contract.Status != contractCompleted || milestoneOf(cv, 1).State != milestoneAutoAccepted || cv.Termination != nil {
		t.Fatalf("after catch-up: %+v %+v", cv.Contract, milestoneOf(cv, 1))
	}
	acc := e.outbox(jobID, TopicDeliveryAccepted)
	if len(acc) != 1 || acc[0].Fields["auto"] != true || len(acc[0].Fields["recipient_ids"].([]any)) != 2 {
		t.Fatalf("auto delivery_accepted = %+v", acc)
	}
	if _, err := e.cons.Terminate(ctx, f, id, "personal", "Dừng"); !errors.Is(err, ErrContractCompleted) {
		t.Fatalf("terminate again: %v", err)
	}
}

func TestDelivery_AutoAcceptTemplate_TerminateWithOpenMilestone_TerminatedAfterCatchUp(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(2, 0)
	e.withAutoAccept(id)
	e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF))
	e.at(30 * 24 * time.Hour)
	cv, err := e.cons.Terminate(ctx, c, id, "personal", "Dừng")
	if err != nil {
		t.Fatal(err)
	}
	if cv.Contract.Status != contractTerminated || milestoneOf(cv, 1).State != milestoneAutoAccepted ||
		milestoneOf(cv, 2).State != milestoneOpen {
		t.Fatalf("after terminate: %s %+v", cv.Contract.Status, cv.Deliveries.Milestones)
	}
}

// C-cases: two decisions on one delivery, two submissions of one milestone, accept racing terminate.
func TestDelivery_Concurrent_OneDecisionOneSubmission(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(2, 1)
	a, b := e.file(f, id, 1, "a.pdf", ndaPDF), e.file(f, id, 1, "b.pdf", ndaPDF)
	errs := race(2, func(i int) error {
		_, err := e.cons.Deliver(ctx, f, id, 1, DeliveryInput{Note: "x", FileIDs: []uuid.UUID{[]uuid.UUID{a.ID, b.ID}[i]}})
		return err
	})
	if ok := countNil(errs); ok != 1 {
		t.Fatalf("concurrent deliver: %v", errs)
	}
	cv, _ := e.cons.Get(ctx, &c, id)
	d := milestoneOf(cv, 1).Deliveries[0].ID
	errs = race(2, func(i int) error {
		var err error
		if i == 0 {
			_, err = e.cons.AcceptDelivery(ctx, c, id, d)
		} else {
			_, err = e.cons.RequestRevision(ctx, c, id, d, "sửa", nil)
		}
		return err
	})
	if countNil(errs) != 1 || !slices.ContainsFunc(errs, func(err error) bool { return errors.Is(err, ErrAlreadyReviewed) }) {
		t.Fatalf("concurrent decisions: %v", errs)
	}
	var n int
	_ = e.pool.QueryRow(ctx, `SELECT count(*) FROM job.delivery_reviews WHERE delivery_id = $1`, d).Scan(&n)
	if n != 1 {
		t.Fatalf("%d decisions", n)
	}
}

func TestDelivery_AcceptRacingTerminate_OneOutcome(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(1, 0)
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0].ID
	errs := race(2, func(i int) error {
		var err error
		if i == 0 {
			_, err = e.cons.AcceptDelivery(ctx, c, id, d)
		} else {
			_, err = e.cons.Terminate(ctx, f, id, "personal", "Dừng")
		}
		return err
	})
	cv, _ := e.cons.Get(ctx, &c, id)
	switch cv.Contract.Status {
	case contractCompleted:
		if errs[0] != nil || !errors.Is(errs[1], ErrContractCompleted) {
			t.Fatalf("completed but %v", errs)
		}
	case contractTerminated:
		if errs[1] != nil || !errors.Is(errs[0], ErrInvalidState) {
			t.Fatalf("terminated but %v", errs)
		}
	default:
		t.Fatalf("status %s after %v", cv.Contract.Status, errs)
	}
}

func race(n int, fn func(i int) error) []error {
	errs := make([]error, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() { defer wg.Done(); errs[i] = fn(i) }()
	}
	wg.Wait()
	return errs
}

func countNil(errs []error) int {
	n := 0
	for _, err := range errs {
		if err == nil {
			n++
		}
	}
	return n
}

// The database keeps the evidence even against direct SQL (D10, D12, D27).
func TestDelivery_Triggers_EvidenceFrozen(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, f, _, id := e.hiredWith(1, 0)
	a := e.file(f, id, 1, "a.pdf", ndaPDF)
	d := milestoneOf(e.deliver(f, id, 1, a), 1).Deliveries[0].ID
	for name, q := range map[string]string{
		"delivery edit":     `UPDATE job.deliveries SET note = 'x' WHERE id = '` + d.String() + `'`,
		"file unlinked":     `UPDATE job.attachments SET delivery_id = NULL WHERE id = '` + a.ID.String() + `'`,
		"file deleted":      `UPDATE job.attachments SET deleted_at = now() WHERE id = '` + a.ID.String() + `'`,
		"file row removed":  `DELETE FROM job.attachments WHERE id = '` + a.ID.String() + `'`,
		"review days":       `UPDATE job.contract_milestones SET review_days = 9 WHERE contract_id = '` + id.String() + `'`,
		"milestone removed": `DELETE FROM job.contract_milestones WHERE contract_id = '` + id.String() + `'`,
	} {
		if _, err := e.pool.Exec(ctx, q); err == nil {
			t.Errorf("%s: allowed", name)
		}
	}
	if _, err := e.pool.Exec(ctx, `UPDATE job.contract_milestones SET due_date = due_date + 1 WHERE contract_id = $1`, id); err != nil {
		t.Errorf("due date change refused: %v", err)
	}
	// version cap: max_revisions 0 allows version 1 only
	_, err := e.pool.Exec(ctx, `INSERT INTO job.deliveries (id, contract_id, milestone_seq, version, note, links, manifest_hash, account_id, at)
		VALUES ($1, $2, 1, 2, 'x', '[]', $3, $4, now())`, uuid.New(), id, make([]byte, 32), f.AccountID)
	if pgCode(err) != "23514" {
		t.Errorf("version over the cap: %v", err)
	}
}

func TestDelivery_ChainHasDeliveryAndReview(t *testing.T) {
	e := newDeliveryEnv(t)
	ch := NewChainUsecase(repository.NewStore(e.pool), 15*time.Minute, "https://testnet.snowtrace.io")
	c, f, _, id := e.hiredWith(1, 0)
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0].ID
	if _, err := e.cons.AcceptDelivery(context.Background(), c, id, d); err != nil {
		t.Fatal(err)
	}
	e.run(ch)
	got := kinds(e.chainOf("contract", id))
	if !slices.Contains(got, "delivery") || !slices.Contains(got, "delivery_review") {
		t.Fatalf("chain kinds = %v", got)
	}
}

func TestDelivery_BoardLockedOnCompleted(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	boards := NewBoardUsecase(repository.NewStore(e.pool))
	c, f, _, id := e.hiredWith(1, 0)
	v, err := boards.Create(ctx, f, id, "code", "EN")
	if err != nil {
		t.Fatal(err)
	}
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0].ID
	if _, err := e.cons.AcceptDelivery(ctx, c, id, d); err != nil {
		t.Fatal(err)
	}
	if _, err := boards.AddCard(ctx, f, id, v.Columns[0].ID, "b"); !errors.Is(err, ErrBoardLocked) {
		t.Fatalf("board after completion: %v", err)
	}
}
