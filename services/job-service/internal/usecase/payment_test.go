package usecase

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Milestone payment record (ADR-062 G6-G9), pure parts.

func TestRightsStatus_Table(t *testing.T) {
	for _, tc := range []struct{ kind, state, payment, want string }{
		{rightsAssignment, milestoneAccepted, paymentConfirmed, rightsTransferred},
		{rightsExclusiveLicense, milestoneAutoAccepted, paymentConfirmed, rightsLicensed},
		{rightsNonExclusiveLicense, milestoneAccepted, paymentConfirmed, rightsLicensed},
		{rightsAssignment, milestoneAccepted, paymentDeclared, rightsWithFreelancer},
		{rightsAssignment, milestoneAccepted, paymentContested, rightsWithFreelancer},
		{rightsAssignment, milestoneInReview, paymentConfirmed, rightsWithFreelancer},
		{rightsAssignment, milestoneOpen, paymentUnpaid, rightsWithFreelancer},
	} {
		if got := rightsStatus(tc.kind, tc.state, tc.payment); got != tc.want {
			t.Errorf("rightsStatus(%s, %s, %s) = %s, want %s", tc.kind, tc.state, tc.payment, got, tc.want)
		}
	}
}

func TestValidatePayment(t *testing.T) {
	signed := time.Date(2026, 11, 20, 3, 0, 0, 0, time.UTC) // 20/11 in Vietnam
	now := time.Date(2026, 11, 24, 3, 0, 0, 0, time.UTC)
	ok := PaymentInput{Method: "bank_transfer", Reference: "FT26328123", PaidOn: "2026-11-24", Note: "Chuyển khoản VCB"}
	if err := validatePayment(ok, signed, now); err != nil {
		t.Fatalf("valid input: %v", err)
	}
	for _, tc := range []struct {
		in    PaymentInput
		field string
	}{
		{PaymentInput{Method: "crypto", Reference: "x", PaidOn: "2026-11-24"}, "method"},
		{PaymentInput{Method: "cash", Reference: " ", PaidOn: "2026-11-24"}, "reference"},
		{PaymentInput{Method: "cash", Reference: strings.Repeat("a", 65), PaidOn: "2026-11-24"}, "reference"},
		{PaymentInput{Method: "cash", Reference: "x", PaidOn: "2026-11-25"}, "paid_on"},
		{PaymentInput{Method: "cash", Reference: "x", PaidOn: "2026-11-19"}, "paid_on"},
		{PaymentInput{Method: "cash", Reference: "x", PaidOn: "24/11/2026"}, "paid_on"},
		{PaymentInput{Method: "cash", Reference: "x", PaidOn: "2026-11-24", Note: strings.Repeat("a", 501)}, "note"},
	} {
		err := validatePayment(tc.in, signed, now)
		var ve *ValidationError
		if !errors.As(err, &ve) || ve.Fields[tc.field] == "" {
			t.Errorf("%+v: %v, want field %s", tc.in, err, tc.field)
		}
	}
}

func TestApplyPayments_StateAndRights(t *testing.T) {
	at := time.Date(2026, 11, 24, 3, 0, 0, 0, time.UTC)
	d1, d2 := uuid.New(), uuid.New()
	mds := []MilestoneDelivery{{Seq: 1, State: milestoneAccepted}, {Seq: 2, State: milestoneAccepted}, {Seq: 3, State: milestoneAccepted},
		{Seq: 4, State: milestoneOpen}}
	ps := []entity.MilestonePayment{
		{ID: d1, MilestoneSeq: 1, Kind: paymentDeclared, At: at},
		{ID: uuid.New(), MilestoneSeq: 1, Kind: paymentConfirmed, DeclarationID: &d1, At: at.Add(time.Hour)},
		{ID: d2, MilestoneSeq: 2, Kind: paymentDeclared, At: at},
		{ID: uuid.New(), MilestoneSeq: 2, Kind: paymentContested, DeclarationID: &d2, Reason: "chưa nhận", At: at.Add(time.Hour)},
		{ID: uuid.New(), MilestoneSeq: 3, Kind: paymentDeclared, At: at},
	}
	applyPayments(mds, rightsAssignment, ps)
	for i, want := range []struct{ payment, rights string }{
		{paymentConfirmed, rightsTransferred}, {paymentContested, rightsWithFreelancer},
		{paymentDeclared, rightsWithFreelancer}, {paymentUnpaid, rightsWithFreelancer},
	} {
		if mds[i].Payment != want.payment || mds[i].Rights != want.rights {
			t.Errorf("milestone %d: %s/%s, want %s/%s", i+1, mds[i].Payment, mds[i].Rights, want.payment, want.rights)
		}
	}
	if mds[0].PaymentConfirmedAt == nil || !mds[0].PaymentConfirmedAt.Equal(at.Add(time.Hour)) || len(mds[0].Payments) != 2 {
		t.Errorf("milestone 1: %+v", mds[0])
	}
	if mds[3].Payments == nil {
		t.Error("milestone 4: Payments must be [] not null")
	}
}

func TestValidatePayment_ProofStandsForReference(t *testing.T) {
	signed := vnTime(2026, 11, 1, 9, 0)
	now := vnTime(2026, 11, 25, 9, 0)
	in := PaymentInput{Method: "bank_transfer", PaidOn: "2026-11-24"}
	if _, ok := fieldsOf(t, validatePayment(in, signed, now))["reference"]; !ok {
		t.Fatal("no reference, no proof: want an error on reference")
	}
	id := uuid.New()
	in.ProofFileID = &id
	if err := validatePayment(in, signed, now); err != nil {
		t.Fatalf("proof without reference: %v", err)
	}
}

func TestValidatePayee_Table(t *testing.T) {
	qr := uuid.New()
	for _, c := range []struct {
		in    PayeeInput
		field string // "" = valid
	}{
		{PayeeInput{BankBIN: "970436", AccountNo: "0123456789", AccountName: "NGUYEN VAN A"}, ""},
		{PayeeInput{QRFileID: &qr}, ""},
		{PayeeInput{BankBIN: "970436", AccountNo: "0123456789", AccountName: "A", QRFileID: &qr}, ""},
		{PayeeInput{}, "account_no"},
		{PayeeInput{BankBIN: "97043", AccountNo: "0123456789", AccountName: "A"}, "bank_bin"},
		{PayeeInput{BankBIN: "970436", AccountNo: "012", AccountName: "A"}, "account_no"},
		{PayeeInput{BankBIN: "970436", AccountNo: "0123-456", AccountName: "A"}, "account_no"},
		{PayeeInput{BankBIN: "970436", AccountNo: "0123456789"}, "account_name"},
		{PayeeInput{AccountName: "A", QRFileID: &qr}, "bank_bin"},
	} {
		err := validatePayee(c.in)
		if c.field == "" {
			if err != nil {
				t.Errorf("%+v: %v", c.in, err)
			}
			continue
		}
		if _, ok := fieldsOf(t, err)[c.field]; !ok {
			t.Errorf("%+v: want %s, got %v", c.in, c.field, err)
		}
	}
}
