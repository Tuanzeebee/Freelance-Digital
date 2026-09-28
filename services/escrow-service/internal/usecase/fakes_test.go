package usecase

import (
	"context"
	"errors"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// fakeTx is an in-memory OrderTx. failOn makes the named method error so
// tests can prove nothing partial is written.
type fakeTx struct {
	orders map[uuid.UUID]*entity.Order
	events []entity.OrderEvent
	ledger []entity.LedgerEntry
	outbox []string // routing keys
	failOn string
}

var errFake = errors.New("fake failure")

func newFakeTx(orders ...*entity.Order) *fakeTx {
	f := &fakeTx{orders: map[uuid.UUID]*entity.Order{}}
	for _, o := range orders {
		f.orders[o.ID] = o
	}
	return f
}

func (f *fakeTx) LockOrder(_ context.Context, id uuid.UUID) (*entity.Order, error) {
	o, ok := f.orders[id]
	if !ok {
		return nil, errors.New("not found")
	}
	cp := *o
	return &cp, nil
}

func (f *fakeTx) SaveOrder(_ context.Context, o *entity.Order) error {
	if f.failOn == "SaveOrder" {
		return errFake
	}
	cp := *o
	f.orders[o.ID] = &cp
	return nil
}

func (f *fakeTx) LastEvent(_ context.Context, id uuid.UUID) (int, []byte, error) {
	seq, hash := 0, []byte(nil)
	for _, e := range f.events {
		if e.OrderID == id && e.Seq > seq {
			seq, hash = e.Seq, e.EventHash
		}
	}
	return seq, hash, nil
}

func (f *fakeTx) AppendEvent(_ context.Context, e entity.OrderEvent) error {
	if f.failOn == "AppendEvent" {
		return errFake
	}
	f.events = append(f.events, e)
	return nil
}

func (f *fakeTx) PostLedger(_ context.Context, entries []entity.LedgerEntry) error {
	f.ledger = append(f.ledger, entries...)
	return nil
}

func (f *fakeTx) Enqueue(_ context.Context, _, key string, _ []byte) error {
	f.outbox = append(f.outbox, key)
	return nil
}

// fakeOffers records upserts; stale makes every upsert report "not applied".
type fakeOffers struct {
	got   []entity.Offer
	stale bool
	err   error
}

func (f *fakeOffers) UpsertOffer(_ context.Context, o entity.Offer) (bool, error) {
	if f.err != nil {
		return false, f.err
	}
	f.got = append(f.got, o)
	return !f.stale, nil
}
