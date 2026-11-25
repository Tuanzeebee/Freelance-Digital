package usecase

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Two-sided milestone payment record (ADR-062 G6-G10). Prova moves no money: the client records that it
// paid a milestone, the freelancer confirms or contests it, or records with evidence a receipt the client
// never declared. Only the freelancer, who gives the rights up, can make a milestone confirmed.

// Payment states of a milestone (derived, never stored) and record kinds.
const (
	paymentUnpaid    = "unpaid"
	paymentDeclared  = "declared"
	paymentConfirmed = "confirmed"
	paymentContested = "contested"

	maxPaymentDeclarations = 3
	maxPaymentReference    = 64
	maxPaymentText         = 500
)

// Rights of a milestone's work (G9).
const (
	rightsWithFreelancer = "with_freelancer"
	rightsTransferred    = "transferred"
	rightsLicensed       = "licensed"
)

var paymentMethods = []string{"bank_transfer", "cash", "other"}

// PaymentInput is the evidence of a payment record: a reference, a proof image (G15), or both.
type PaymentInput struct {
	Method    string `json:"method"`
	Reference string `json:"reference"`
	PaidOn    string `json:"paid_on"` // YYYY-MM-DD, Vietnam calendar
	Note      string `json:"note"`
	// ProofFileID is the recorder's own payment_proof image of this milestone (SubmitPaymentFile).
	ProofFileID *uuid.UUID `json:"proof_file_id"`
}

// rightsStatus is who holds the rights to a milestone's work: they pass only once it is accepted and its
// payment confirmed (contract-v1 §6).
func rightsStatus(rightsKind, state, payment string) string {
	if (state != milestoneAccepted && state != milestoneAutoAccepted) || payment != paymentConfirmed {
		return rightsWithFreelancer
	}
	if rightsKind == rightsAssignment {
		return rightsTransferred
	}
	return rightsLicensed
}

// validatePayment checks a declaration: paid on a day between signing and today (Vietnam); a reference
// unless a proof image stands for it.
func validatePayment(in PaymentInput, signedAt, now time.Time) error {
	ch := &checker{f: map[string]string{}, publish: true}
	ch.enum("method", in.Method, paymentMethods)
	lo := 1
	if in.ProofFileID != nil {
		lo = 0
	}
	ch.signed("reference", in.Reference, lo, maxPaymentReference)
	if in.Note != "" {
		ch.signed("note", in.Note, 0, maxPaymentText)
	}
	day, err := time.ParseInLocation("2006-01-02", in.PaidOn, vnLoc)
	switch {
	case err != nil:
		ch.fail("paid_on", "must be YYYY-MM-DD")
	case day.After(vnToday(now)):
		ch.fail("paid_on", "must not be in the future")
	case day.Before(vnToday(signedAt)):
		ch.fail("paid_on", "must not be before the contract was signed")
	}
	if len(ch.f) > 0 {
		return &ValidationError{Fields: ch.f}
	}
	return nil
}

// milestonePayment is the payment state of one milestone from its records (oldest first).
type milestonePayment struct {
	state       string
	confirmedAt *time.Time
	open        *entity.MilestonePayment // the newest declaration with no answer
	declared    int
	records     []entity.MilestonePayment
}

func paymentOf(ps []entity.MilestonePayment, seq int) milestonePayment {
	out := milestonePayment{state: paymentUnpaid, records: []entity.MilestonePayment{}}
	answered := map[uuid.UUID]string{}
	for _, p := range ps {
		if p.MilestoneSeq == seq && p.DeclarationID != nil {
			answered[*p.DeclarationID] = p.Kind
		}
	}
	for i := range ps {
		p := &ps[i]
		if p.MilestoneSeq != seq {
			continue
		}
		out.records = append(out.records, *p)
		switch p.Kind {
		case paymentConfirmed:
			if out.confirmedAt == nil {
				out.state, out.confirmedAt = paymentConfirmed, &p.At
			}
		case paymentDeclared:
			out.declared++
			out.open = nil
			if _, ok := answered[p.ID]; !ok {
				out.open = p
			}
			if out.confirmedAt == nil {
				out.state = paymentDeclared
				if answered[p.ID] == paymentContested {
					out.state = paymentContested
				}
			}
		}
	}
	return out
}

// applyPayments sets each milestone's payment state, records and rights (pure).
func applyPayments(mds []MilestoneDelivery, rightsKind string, ps []entity.MilestonePayment) {
	for i := range mds {
		mp := paymentOf(ps, mds[i].Seq)
		mds[i].Payment, mds[i].PaymentConfirmedAt, mds[i].Payments = mp.state, mp.confirmedAt, mp.records
		mds[i].Rights = rightsStatus(rightsKind, mds[i].State, mp.state)
		if mp.state == paymentConfirmed {
			mds[i].PaymentOverdue = false
		}
	}
}

// paymentEvent is the payload of a payment event: the milestone only, to the other party.
func paymentEvent(c *entity.Contract, title string, seq int, recipient uuid.UUID) jobEvent {
	ev := contractEvent(c, title, recipient)
	ev.MilestoneSeq = seq
	return ev
}

// lockedPayment runs fn under the contract lock for a party of role on milestone seq of a contract that
// can still record payments (signed, completed or terminated), with the milestone's payment state.
func (u *ContractUsecase) lockedPayment(ctx context.Context, v Viewer, id uuid.UUID, seq int, role string,
	fn func(tx *repository.Tx, j *entity.Job, c *entity.Contract, mp milestonePayment) error) error {
	return u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		switch got := contractRole(c, &v); {
		case got == "":
			return ErrNotFound
		case got != role:
			return ErrForbidden
		case !paymentOpen(c):
			return ErrPaymentClosed
		}
		ms, err := tx.Milestones(ctx, c.ID)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(ms, func(m entity.Milestone) bool { return m.Seq == seq }) {
			return ErrNotFound
		}
		ps, err := tx.PaymentsFor(ctx, c.ID)
		if err != nil {
			return err
		}
		mp := paymentOf(ps, seq)
		if mp.state == paymentConfirmed {
			return ErrPaymentClosed
		}
		return fn(tx, j, c, mp)
	})
}

// DeclarePayment is the client recording that it paid milestone seq in full (G6, G7).
func (u *ContractUsecase) DeclarePayment(ctx context.Context, v Viewer, id uuid.UUID, seq int, in PaymentInput) (*ContractView, error) {
	in.Reference, in.Note = strings.TrimSpace(in.Reference), strings.TrimSpace(in.Note)
	err := u.lockedPayment(ctx, v, id, seq, partyClient, func(tx *repository.Tx, j *entity.Job, c *entity.Contract, mp milestonePayment) error {
		switch {
		case mp.open != nil:
			return ErrDeclarationOpen
		case mp.declared >= maxPaymentDeclarations:
			return ErrDeclarationsExhausted
		}
		p, err := u.evidenced(ctx, tx, c, seq, paymentDeclared, v.AccountID, in)
		if err != nil {
			return err
		}
		if err := insertEvidence(ctx, tx, p); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicPaymentDeclared, paymentEvent(c, j.Title, seq, c.FreelancerID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.DeclarePayment: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// ConfirmPayment is the freelancer confirming the client's open declaration (G6): the declaration carries
// the evidence, this records the freelancer's agreement with it.
func (u *ContractUsecase) ConfirmPayment(ctx context.Context, v Viewer, id uuid.UUID, seq int, declarationID uuid.UUID) (*ContractView, error) {
	err := u.lockedPayment(ctx, v, id, seq, partyFreelancer, func(tx *repository.Tx, j *entity.Job, c *entity.Contract, mp milestonePayment) error {
		if err := answerable(mp, declarationID); err != nil {
			return err
		}
		p := &entity.MilestonePayment{ID: uuid.New(), ContractID: c.ID, MilestoneSeq: seq, Kind: paymentConfirmed,
			AccountID: v.AccountID, DeclarationID: &declarationID, At: u.now()}
		if err := insertAnswer(ctx, tx, p); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicPaymentConfirmed, paymentEvent(c, j.Title, seq, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.ConfirmPayment: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// RecordReceipt is the freelancer stating, on its own, that milestone seq was paid in full when the client
// never declared it (G6, rev. 24/11/2026). It is the payee's statement against its own rights, so only
// the freelancer can make it, and it needs the same evidence as a declaration (method, reference, paid_on;
// the amount is the milestone's). With a declaration still waiting, the freelancer answers that instead
// (ErrDeclarationOpen). Rights still pass only once the milestone is accepted (rightsStatus).
func (u *ContractUsecase) RecordReceipt(ctx context.Context, v Viewer, id uuid.UUID, seq int, in PaymentInput) (*ContractView, error) {
	in.Reference, in.Note = strings.TrimSpace(in.Reference), strings.TrimSpace(in.Note)
	err := u.lockedPayment(ctx, v, id, seq, partyFreelancer, func(tx *repository.Tx, j *entity.Job, c *entity.Contract, mp milestonePayment) error {
		if mp.open != nil {
			return ErrDeclarationOpen
		}
		p, err := u.evidenced(ctx, tx, c, seq, paymentConfirmed, v.AccountID, in)
		if err != nil {
			return err
		}
		if err := insertEvidence(ctx, tx, p); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicPaymentConfirmed, paymentEvent(c, j.Title, seq, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.RecordReceipt: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// evidenced validates in and builds a record of kind that carries it, with the milestone amount.
func (u *ContractUsecase) evidenced(ctx context.Context, tx *repository.Tx, c *entity.Contract, seq int, kind string, by uuid.UUID, in PaymentInput) (*entity.MilestonePayment, error) {
	now := u.now()
	if c.SignedAt == nil {
		return nil, ErrPaymentClosed
	}
	if err := validatePayment(in, *c.SignedAt, now); err != nil {
		return nil, err
	}
	if in.ProofFileID != nil {
		if err := usablePaymentFile(ctx, tx, c, *in.ProofFileID, purposePaymentProof, seq, by, "proof_file_id"); err != nil {
			return nil, err
		}
	}
	ms, err := tx.Milestones(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	m := ms[slices.IndexFunc(ms, func(m entity.Milestone) bool { return m.Seq == seq })]
	return &entity.MilestonePayment{ID: uuid.New(), ContractID: c.ID, MilestoneSeq: seq, Kind: kind, AccountID: by,
		Method: in.Method, Reference: in.Reference, PaidOn: in.PaidOn, AmountVND: m.AmountVND, Note: in.Note,
		ProofID: in.ProofFileID, At: now}, nil
}

// insertEvidence appends an evidence row; a proof image already behind another record is a field error.
func insertEvidence(ctx context.Context, tx *repository.Tx, p *entity.MilestonePayment) error {
	err := tx.InsertPayment(ctx, p)
	if errors.Is(err, repository.ErrProofUsed) {
		return &ValidationError{Fields: map[string]string{"proof_file_id": "this image already backs another record"}}
	}
	return err
}

// PayeeInput is where the freelancer asks to be paid (G16): a bank account (all three fields), a bank QR
// image of its own (QRFileID, a payee_qr file), or both.
type PayeeInput struct {
	BankBIN     string     `json:"bank_bin"`
	AccountNo   string     `json:"account_no"`
	AccountName string     `json:"account_name"`
	QRFileID    *uuid.UUID `json:"qr_file_id"`
}

const maxPayeeName = 50

var (
	bankBINPattern   = regexp.MustCompile(`^[0-9]{6}$`)
	accountNoPattern = regexp.MustCompile(`^[0-9A-Za-z]{4,19}$`)
)

// validatePayee checks the account fields: all or none, and at least the account or a QR image.
func validatePayee(in PayeeInput) error {
	ch := &checker{f: map[string]string{}, publish: true}
	bank := in.BankBIN != "" || in.AccountNo != "" || in.AccountName != ""
	switch {
	case bank:
		if !bankBINPattern.MatchString(in.BankBIN) {
			ch.fail("bank_bin", "choose a bank")
		}
		if !accountNoPattern.MatchString(in.AccountNo) {
			ch.fail("account_no", "4 to 19 letters or digits")
		}
		ch.signed("account_name", in.AccountName, 1, maxPayeeName)
	case in.QRFileID == nil:
		ch.fail("account_no", "give a bank account or a QR image")
	}
	if len(ch.f) > 0 {
		return &ValidationError{Fields: ch.f}
	}
	return nil
}

// SetPayee is the freelancer stating where to be paid (G16), while the contract records payments. Each
// call appends a row; the client is shown the newest one, with its time.
func (u *ContractUsecase) SetPayee(ctx context.Context, v Viewer, id uuid.UUID, in PayeeInput) (*ContractView, error) {
	in.BankBIN, in.AccountNo = strings.TrimSpace(in.BankBIN), strings.ToUpper(strings.ReplaceAll(in.AccountNo, " ", ""))
	in.AccountName = strings.ToUpper(strings.Join(strings.Fields(in.AccountName), " "))
	if err := validatePayee(in); err != nil {
		return nil, fmt.Errorf("ContractUsecase.SetPayee: %w", err)
	}
	err := u.locked(ctx, id, func(tx *repository.Tx, _ *entity.Job, c *entity.Contract) error {
		switch role := contractRole(c, &v); {
		case role == "":
			return ErrNotFound
		case role != partyFreelancer:
			return ErrForbidden
		case !paymentOpen(c):
			return ErrPaymentClosed
		}
		if in.QRFileID != nil {
			if err := usablePaymentFile(ctx, tx, c, *in.QRFileID, purposePayeeQR, 0, v.AccountID, "qr_file_id"); err != nil {
				return err
			}
		}
		return tx.InsertPayee(ctx, &entity.ContractPayee{ID: uuid.New(), ContractID: c.ID, AccountID: v.AccountID,
			BankBIN: in.BankBIN, AccountNo: in.AccountNo, AccountName: in.AccountName, QRID: in.QRFileID, At: u.now()})
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.SetPayee: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// ContestPayment is the freelancer saying a declared payment did not arrive, with a reason (G6).
func (u *ContractUsecase) ContestPayment(ctx context.Context, v Viewer, id uuid.UUID, seq int, declarationID uuid.UUID, reason string) (*ContractView, error) {
	reason = strings.TrimSpace(reason)
	err := u.lockedPayment(ctx, v, id, seq, partyFreelancer, func(tx *repository.Tx, j *entity.Job, c *entity.Contract, mp milestonePayment) error {
		if err := answerable(mp, declarationID); err != nil {
			return err
		}
		ch := &checker{f: map[string]string{}, publish: true}
		if ch.signed("reason", reason, 1, maxPaymentText); len(ch.f) > 0 {
			return &ValidationError{Fields: ch.f}
		}
		p := &entity.MilestonePayment{ID: uuid.New(), ContractID: c.ID, MilestoneSeq: seq, Kind: paymentContested,
			AccountID: v.AccountID, DeclarationID: &declarationID, Reason: reason, At: u.now()}
		if err := insertAnswer(ctx, tx, p); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicPaymentContested, paymentEvent(c, j.Title, seq, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.ContestPayment: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// answerable: declarationID is a declaration of this milestone with no answer yet.
func answerable(mp milestonePayment, declarationID uuid.UUID) error {
	i := slices.IndexFunc(mp.records, func(p entity.MilestonePayment) bool { return p.ID == declarationID && p.Kind == paymentDeclared })
	switch {
	case i < 0:
		return ErrNotFound
	case mp.open == nil || mp.open.ID != declarationID:
		return ErrDeclarationAnswered
	}
	return nil
}

func insertAnswer(ctx context.Context, tx *repository.Tx, p *entity.MilestonePayment) error {
	err := tx.InsertPayment(ctx, p)
	if errors.Is(err, repository.ErrDeclarationAnswered) {
		return ErrDeclarationAnswered
	}
	return err
}
