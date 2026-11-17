package usecase

import (
	"context"
	"errors"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// B4.3: an admin records an order dispute as opened in bad faith, after the
// case is over and a ruling went to the seller (eBay's abusive buyer policy).
// It is a separate step on purpose:
//   - the ruling, its EIP-712 signature and four-eyes stay as they are;
//   - an appeal can still overturn the ruling, so nobody is marked before it
//     is final;
//   - a fix the buyer accepted is an agreement, never bad faith.
//
// The strike only informs staff (buyer history, B4.2); no rule acts on it.
// Another admin can revoke it.

const (
	strikeBuyerAbusive  = "buyer_abusive_dispute"
	actionAbuseRecorded = "buyer_abuse_recorded"
	actionAbuseRevoked  = "buyer_abuse_revoked"
)

// ErrAlreadyRecorded: the case already marked its buyer (409), revoked or not.
var ErrAlreadyRecorded = errors.New("this dispute was already recorded as abusive")

// RecordBuyerAbuse gives the buyer of a closed order dispute a bad-faith strike.
func (u *CaseUsecase) RecordBuyerAbuse(ctx context.Context, v Viewer, caseNo, rationale string) (*entity.Case, error) {
	rationale, err := cleanRationale(rationale)
	if err != nil {
		return nil, err
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleAdmin {
			return ErrForbidden // a party is never staff on its own case (roleIn); moderators cannot mark
		}
		if c.Kind != entity.KindOrderDispute || c.BuyerID == nil ||
			(c.Status != entity.StatusClosed && c.Status != entity.StatusFinal) {
			return ErrInvalidState
		}
		d, err := tx.LatestDecision(ctx, c.ID) // an appeal's ruling, when there is one; CLOSED/FINAL always has one
		if err != nil {
			return err
		}
		if d.Outcome != outcomeFavorSeller || d.DecidedVia == decidedViaAgreement {
			return ErrInvalidState
		}
		marked, err := tx.HasStrike(ctx, c.ID, *c.BuyerID, strikeBuyerAbusive)
		if err != nil {
			return err
		}
		if marked {
			return ErrAlreadyRecorded
		}
		if err := tx.InsertStrike(ctx, repository.Strike{AccountID: c.BuyerID, Subject: strikeBuyerAbusive, CaseID: c.ID,
			Severity: 1, ExpiresAt: now.Add(u.cfg.StrikeTTL)}); err != nil {
			return err
		}
		id := v.AccountID
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: actionAbuseRecorded, Actor: entity.ActorAdmin,
			ActorID: &id, Payload: digest(struct{ Subject, Rationale string }{strikeBuyerAbusive, rationale}),
			Summary: "An admin recorded the dispute as opened in bad faith"}, now)
	})
}

// RevokeBuyerAbuse lifts that strike. The admin who recorded it cannot: a
// second admin corrects the first.
func (u *CaseUsecase) RevokeBuyerAbuse(ctx context.Context, v Viewer, caseNo, rationale string) (*entity.Case, error) {
	rationale, err := cleanRationale(rationale)
	if err != nil {
		return nil, err
	}
	return u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, now time.Time) error {
		if role != roleAdmin {
			return ErrForbidden
		}
		if c.Kind != entity.KindOrderDispute || c.BuyerID == nil {
			return ErrInvalidState
		}
		by, err := tx.LastEventActor(ctx, c.ID, actionAbuseRecorded)
		if err != nil {
			return err
		}
		if by == nil {
			return ErrInvalidState
		}
		if *by == v.AccountID {
			return ErrForbidden
		}
		n, err := tx.RevokeStrike(ctx, c.ID, *c.BuyerID, strikeBuyerAbusive, now)
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrInvalidState // already revoked
		}
		id := v.AccountID
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: actionAbuseRevoked, Actor: entity.ActorAdmin,
			ActorID: &id, Payload: digest(struct{ Subject, Rationale string }{strikeBuyerAbusive, rationale}),
			Summary: "An admin revoked the bad-faith record"}, now)
	})
}
