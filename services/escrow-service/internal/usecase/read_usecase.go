package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// TimelineEvent is one state change as its participants see it.
type TimelineEvent struct {
	Seq        int       `json:"seq"`
	FromStatus string    `json:"from_status"`
	ToStatus   string    `json:"to_status"`
	Actor      string    `json:"actor"`
	At         time.Time `json:"at"`
	AnchorTx   string    `json:"anchor_tx,omitempty"` // set once the event's batch is on chain
}

// TimelineMoney is one money movement of the order.
type TimelineMoney struct {
	Kind     string    `json:"kind"`
	Detail   string    `json:"detail,omitempty"`
	Status   string    `json:"status"`
	Currency string    `json:"currency"`
	Amount   string    `json:"amount"`
	At       time.Time `json:"at"`
}

// Timeline is GET /orders/:id/timeline (spec escrow-9).
type Timeline struct {
	OrderID string          `json:"order_id"`
	Status  string          `json:"status"`
	Events  []TimelineEvent `json:"events"`
	Money   []TimelineMoney `json:"money"`
}

// Timeline returns an order's state changes and money movements to its buyer,
// seller or an admin (others get ErrNotFound, as for GET /orders/:id).
func (u *OrderUsecase) Timeline(ctx context.Context, viewer Viewer, id uuid.UUID) (*Timeline, error) {
	o, err := u.store.GetOrder(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Timeline: %w", err)
	}
	if viewer.AccountID != o.BuyerID && viewer.AccountID != o.SellerID && !viewer.Admin {
		return nil, ErrNotFound
	}
	rows, err := u.store.OrderProof(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Timeline: %w", err)
	}
	money, err := u.store.OrderMoney(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Timeline: %w", err)
	}
	t := &Timeline{OrderID: id.String(), Status: string(o.Status),
		Events: make([]TimelineEvent, 0, len(rows)), Money: make([]TimelineMoney, 0, len(money))}
	for _, r := range rows {
		e := TimelineEvent{Seq: r.Event.Seq, FromStatus: string(r.Event.FromStatus), ToStatus: string(r.Event.ToStatus),
			Actor: string(r.Event.Actor), At: r.Event.CreatedAt}
		if r.Batch != nil && r.Batch.Status == "ANCHORED" {
			e.AnchorTx = r.Batch.TxHash
		}
		t.Events = append(t.Events, e)
	}
	for _, m := range money {
		t.Money = append(t.Money, TimelineMoney(m))
	}
	return t, nil
}

// Summary is GET /me/escrow-summary: the viewer's orders per currency, as
// buyer and as seller.
type Summary struct {
	AsBuyer  []repository.BuyerSummary  `json:"as_buyer"`
	AsSeller []repository.SellerSummary `json:"as_seller"`
}

// Summary aggregates the viewer's escrow position.
func (u *OrderUsecase) Summary(ctx context.Context, viewer Viewer) (*Summary, error) {
	b, s, err := u.store.EscrowSummary(ctx, viewer.AccountID)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Summary: %w", err)
	}
	if b == nil {
		b = []repository.BuyerSummary{}
	}
	if s == nil {
		s = []repository.SellerSummary{}
	}
	return &Summary{AsBuyer: b, AsSeller: s}, nil
}
