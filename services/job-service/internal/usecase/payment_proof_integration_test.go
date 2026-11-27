package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Transfer screenshots and where to be paid (ADR-062 G15-G16).

// paymentFile uploads, completes and (when approve) approves a payment image of who.
func (e *deliveryEnv) paymentFile(who Viewer, id uuid.UUID, kind string, seq int, approve bool) *entity.Attachment {
	e.t.Helper()
	ctx := context.Background()
	r := fileReq("chuyen-khoan.png", pngData)
	up, err := e.att.SubmitPaymentFile(ctx, who, id, PaymentFileRequest{Filename: r.Filename, Size: r.Size, SHA256: r.SHA256,
		Kind: kind, MilestoneSeq: seq})
	if err != nil {
		e.t.Fatalf("SubmitPaymentFile: %v", err)
	}
	_ = e.blob.Put(ctx, "stg", up.Attachment.StorageKey, pngData)
	a, err := e.att.CompletePaymentFile(ctx, who, id, up.Attachment.ID)
	if err != nil {
		e.t.Fatalf("CompletePaymentFile: %v", err)
	}
	if approve && a.Moderation == moderationPending {
		if err := e.att.ApplyModeration(ctx, a.JobID, a.ID, "safe"); err != nil {
			e.t.Fatal(err)
		}
		a.Moderation = moderationApproved
	}
	return a
}

func fieldErr(t *testing.T, err error, field string) {
	t.Helper()
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields[field] == "" {
		t.Fatalf("want a validation error on %s, got %v", field, err)
	}
}

func TestPaymentProof_DeclareWithImageOnly_StoredChainedAndShownToFreelancer(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	proof := e.paymentFile(c, id, paymentFileProof, 1, true)
	// the freelancer cannot see a proof that is not on the record yet
	if _, _, err := e.att.PaymentFileContent(ctx, &f, id, proof.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unshared proof to the freelancer: %v", err)
	}
	in := paidToday(e)
	in.Reference, in.ProofFileID = "", &proof.ID
	cv, err := e.cons.DeclarePayment(ctx, c, id, 1, in)
	if err != nil {
		t.Fatal(err)
	}
	p := milestoneOf(cv, 1).Payments[0]
	if p.ProofID == nil || *p.ProofID != proof.ID || p.Reference != "" {
		t.Fatalf("declared: %+v", p)
	}
	if _, data, err := e.att.PaymentFileContent(ctx, &f, id, proof.ID); err != nil || string(data) != string(pngData) {
		t.Fatalf("shared proof to the freelancer: %v", err)
	}
	// the chain carries the image hash
	var payload string
	for _, src := range e.unchained() {
		if src.SourceKey == "milestone_payment:"+p.ID.String() {
			payload = string(src.Payload)
		}
	}
	if !strings.Contains(payload, `"proof_sha256"`) || !strings.Contains(payload, proof.ID.String()) {
		t.Fatalf("payload without the proof: %s", payload)
	}
	// one image backs one record
	if _, err := e.cons.ContestPayment(ctx, f, id, 1, p.ID, "Chưa thấy tiền"); err != nil {
		t.Fatal(err)
	}
	_, err = e.cons.DeclarePayment(ctx, c, id, 1, in)
	fieldErr(t, err, "proof_file_id")
}

func TestPaymentProof_NeitherReferenceNorImage_400(t *testing.T) {
	e := newDeliveryEnv(t)
	c, _, _, id := e.acceptedMilestone()
	in := paidToday(e)
	in.Reference = ""
	_, err := e.cons.DeclarePayment(context.Background(), c, id, 1, in)
	fieldErr(t, err, "reference")
}

func TestPaymentProof_OthersOrWrongMilestoneOrQRImage_400(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	theirs := e.paymentFile(f, id, paymentFileProof, 1, true)
	qr := e.paymentFile(f, id, paymentFileQR, 0, true)
	for name, fid := range map[string]uuid.UUID{"the freelancer's proof": theirs.ID, "a QR image": qr.ID, "unknown": uuid.New()} {
		in := paidToday(e)
		in.ProofFileID = &fid
		_, err := e.cons.DeclarePayment(ctx, c, id, 1, in)
		var ve *ValidationError
		if !errors.As(err, &ve) || ve.Fields["proof_file_id"] == "" {
			t.Errorf("%s: %v", name, err)
		}
	}
	// a rejected image cannot back a record
	bad := e.paymentFile(c, id, paymentFileProof, 1, false)
	if err := e.att.ApplyModeration(ctx, bad.JobID, bad.ID, "nsfw"); err != nil {
		t.Fatal(err)
	}
	in := paidToday(e)
	in.ProofFileID = &bad.ID
	_, err := e.cons.DeclarePayment(ctx, c, id, 1, in)
	fieldErr(t, err, "proof_file_id")
}

func TestPaymentFile_Submit_RulesAndRoles(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, _, _, id := e.acceptedMilestone()
	r := fileReq("bien-lai.pdf", ndaPDF)
	_, err := e.att.SubmitPaymentFile(ctx, c, id, PaymentFileRequest{Filename: r.Filename, Size: r.Size, SHA256: r.SHA256, Kind: paymentFileProof, MilestoneSeq: 1})
	fieldErr(t, err, "filename")
	r = fileReq("qr.png", pngData)
	_, err = e.att.SubmitPaymentFile(ctx, c, id, PaymentFileRequest{Filename: r.Filename, Size: r.Size, SHA256: r.SHA256, Kind: paymentFileQR})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("client QR: %v", err)
	}
	_, err = e.att.SubmitPaymentFile(ctx, c, id, PaymentFileRequest{Filename: r.Filename, Size: r.Size, SHA256: r.SHA256, Kind: paymentFileProof, MilestoneSeq: 4})
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown milestone: %v", err)
	}
	stranger := Viewer{AccountID: uuid.New(), Roles: []string{"BOTH"}}
	_, err = e.att.SubmitPaymentFile(ctx, stranger, id, PaymentFileRequest{Filename: r.Filename, Size: r.Size, SHA256: r.SHA256, Kind: paymentFileProof, MilestoneSeq: 1})
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
}

// Payment files belong to the contract: the job's client must not complete, read or delete the
// freelancer's proof or payee QR through the generic brief attachment routes (only the contract's
// payment-file routes, with their uploader and sharing rules, may touch them).
func TestPaymentFile_BriefRoutes_NeverServeOrRemoveIt(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.acceptedMilestone()
	qr := e.paymentFile(f, id, paymentFileQR, 0, true)
	if _, err := e.cons.SetPayee(ctx, f, id, PayeeInput{BankBIN: "970436", AccountNo: "0123456789", AccountName: "NGUYEN VAN A", QRFileID: &qr.ID}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := e.att.Content(ctx, &c, jobID, qr.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("brief content: %v", err)
	}
	if _, err := e.att.Complete(ctx, c, jobID, qr.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("brief complete: %v", err)
	}
	if err := e.att.Remove(ctx, c, jobID, qr.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("brief remove: %v", err)
	}
	if _, _, err := e.att.PaymentFileContent(ctx, &c, id, qr.ID); err != nil {
		t.Fatalf("the shared QR must survive: %v", err)
	}
}

func TestPayee_SetBankAndQR_NewestShownWithTime_QRVisibleToClient(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	if v := mustGet(t, e, c, id); v.Deliveries.Payee != nil {
		t.Fatalf("payee before: %+v", v.Deliveries.Payee)
	}
	if _, err := e.cons.SetPayee(ctx, f, id, PayeeInput{BankBIN: "970436", AccountNo: "0123 456 789", AccountName: "  nguyen  van a "}); err != nil {
		t.Fatal(err)
	}
	qr := e.paymentFile(f, id, paymentFileQR, 0, true)
	if _, _, err := e.att.PaymentFileContent(ctx, &c, id, qr.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unshared QR to the client: %v", err)
	}
	cv, err := e.cons.SetPayee(ctx, f, id, PayeeInput{BankBIN: "970436", AccountNo: "0123456789", AccountName: "NGUYEN VAN A", QRFileID: &qr.ID})
	if err != nil {
		t.Fatal(err)
	}
	p := mustGet(t, e, c, id).Deliveries.Payee
	if p == nil || p.AccountNo != "0123456789" || p.AccountName != "NGUYEN VAN A" || p.QRID == nil || *p.QRID != qr.ID || p.At.IsZero() {
		t.Fatalf("payee: %+v (freelancer view %+v)", p, cv.Deliveries.Payee)
	}
	if _, _, err := e.att.PaymentFileContent(ctx, &c, id, qr.ID); err != nil {
		t.Fatalf("shared QR to the client: %v", err)
	}
	var rows int
	if err := e.pool.QueryRow(ctx, `SELECT count(*) FROM job.contract_payees WHERE contract_id = $1`, id).Scan(&rows); err != nil || rows != 2 {
		t.Fatalf("payee history rows: %d %v", rows, err)
	}
	// QR only is fine; nothing at all is not
	if _, err := e.cons.SetPayee(ctx, f, id, PayeeInput{QRFileID: &qr.ID}); err != nil {
		t.Fatalf("QR only: %v", err)
	}
	_, err = e.cons.SetPayee(ctx, f, id, PayeeInput{})
	fieldErr(t, err, "account_no")
	_, err = e.cons.SetPayee(ctx, f, id, PayeeInput{BankBIN: "VCB", AccountNo: "12", AccountName: "A"})
	fieldErr(t, err, "bank_bin")
	if _, err := e.cons.SetPayee(ctx, c, id, PayeeInput{BankBIN: "970436", AccountNo: "0123456789", AccountName: "A"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("client sets payee: %v", err)
	}
	// the client's proof is no payee QR
	proof := e.paymentFile(c, id, paymentFileProof, 1, true)
	_, err = e.cons.SetPayee(ctx, f, id, PayeeInput{QRFileID: &proof.ID})
	fieldErr(t, err, "qr_file_id")
}

func TestPaymentProofMigration_DownRefusedWithPayee(t *testing.T) {
	e := newDeliveryEnv(t)
	_, f, _, id := e.acceptedMilestone()
	if _, err := e.cons.SetPayee(context.Background(), f, id, PayeeInput{BankBIN: "970436", AccountNo: "0123456789", AccountName: "A"}); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(e.pool, 29, "down"); err == nil || !strings.Contains(err.Error(), "payees exist") {
		t.Fatalf("0029 down with a payee: %v", err)
	}
}
