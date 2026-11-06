package usecase

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
)

// fakeStore keeps rows in memory with the same (source_event_id, recipient_id) uniqueness as the
// table, newest row first.
type fakeStore struct {
	mu        sync.Mutex
	rows      []entity.Notification
	err       error // returned by every call when set
	gotLimit  int
	gotAfter  *repository.Cursor
	gotNow    time.Time
	readCalls int
}

func (f *fakeStore) InsertMany(_ context.Context, ns []entity.Notification) ([]entity.Notification, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err != nil {
		return nil, f.err
	}
	var inserted []entity.Notification
	for _, n := range ns {
		dup := false
		for _, r := range f.rows {
			if r.SourceEventID == n.SourceEventID && r.RecipientID == n.RecipientID {
				dup = true
			}
		}
		if dup {
			continue
		}
		n.ID, n.CreatedAt = uuid.New(), time.Now()
		f.rows = append([]entity.Notification{n}, f.rows...)
		inserted = append(inserted, n)
	}
	return inserted, nil
}

func (f *fakeStore) List(_ context.Context, recipient uuid.UUID, after *repository.Cursor, limit int) ([]entity.Notification, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.gotLimit, f.gotAfter = limit, after
	if f.err != nil {
		return nil, f.err
	}
	var out []entity.Notification
	for _, r := range f.rows {
		if r.RecipientID == recipient && len(out) < limit {
			out = append(out, r)
		}
	}
	return out, nil
}

func (f *fakeStore) UnreadCount(_ context.Context, recipient uuid.UUID) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err != nil {
		return 0, f.err
	}
	n := 0
	for _, r := range f.rows {
		if r.RecipientID == recipient && r.ReadAt == nil {
			n++
		}
	}
	return n, nil
}

func (f *fakeStore) MarkRead(_ context.Context, recipient, id uuid.UUID, now time.Time) (*entity.Notification, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.gotNow = now
	if f.err != nil {
		return nil, f.err
	}
	for i, r := range f.rows {
		if r.ID == id && r.RecipientID == recipient {
			if r.ReadAt == nil {
				f.rows[i].ReadAt = &now
			}
			c := f.rows[i]
			return &c, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeStore) MarkAllRead(_ context.Context, recipient uuid.UUID, now time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.gotNow = now
	if f.err != nil {
		return 0, f.err
	}
	n := 0
	for i, r := range f.rows {
		if r.RecipientID == recipient && r.ReadAt == nil {
			f.rows[i].ReadAt = &now
			n++
		}
	}
	return n, nil
}

type countingPusher struct {
	mu      sync.Mutex
	pushed  []entity.Notification
	signals []Signal
}

func (p *countingPusher) Signal(_ context.Context, s Signal) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.signals = append(p.signals, s)
}

func (p *countingPusher) Push(_ context.Context, n entity.Notification) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.pushed = append(p.pushed, n)
}

func newUC() (*NotificationUsecase, *fakeStore, *countingPusher) {
	s, p := &fakeStore{}, &countingPusher{}
	return NewNotificationUsecase(s, p), s, p
}

func TestIngest_SameMessageTwice_OneRowOnePush(t *testing.T) {
	uc, store, push := newUC()
	body := proposalPayload(t)
	for i := 0; i < 2; i++ {
		if err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicProposalSubmitted, body, "outbox-1"); err != nil {
			t.Fatalf("delivery %d: %v", i+1, err)
		}
	}
	if len(store.rows) != 1 {
		t.Fatalf("%d rows stored, want 1", len(store.rows))
	}
	if len(push.pushed) != 1 || push.pushed[0].RecipientID != clientID || push.pushed[0].ID == uuid.Nil {
		t.Fatalf("pushed %+v, want exactly the one inserted row with its id", push.pushed)
	}
}

func TestIngest_NoMessageID_RedeliveryStillOneRow(t *testing.T) {
	uc, store, push := newUC()
	body := payloadAsset(t)
	for i := 0; i < 3; i++ {
		if err := uc.Ingest(context.Background(), ExchangeAssetEvents, TopicDetectionCompleted, body, ""); err != nil {
			t.Fatal(err)
		}
	}
	if len(store.rows) != 1 || len(push.pushed) != 1 {
		t.Fatalf("rows=%d pushes=%d, want 1 and 1", len(store.rows), len(push.pushed))
	}
}

func payloadAsset(t *testing.T) []byte {
	return payload(t, map[string]any{"asset_id": assetID, "owner_id": ownerID, "verdict": "OK", "level": "low"})
}

func TestIngest_PermanentError_NothingStoredOrPushed(t *testing.T) {
	uc, store, push := newUC()
	err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicProposalSubmitted, []byte(`nope`), "m")
	if !errors.Is(err, ErrPermanent) {
		t.Fatalf("got %v, want ErrPermanent", err)
	}
	if len(store.rows) != 0 || len(push.pushed) != 0 {
		t.Fatal("a bad event must not store or push anything")
	}
}

func TestIngest_NoRecipients_NoStoreCall(t *testing.T) {
	uc, store, push := newUC()
	store.err = errors.New("must not be called")
	err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicJobClosed, closedPayload(t, "owner", "", []uuid.UUID{}), "m")
	if err != nil || len(push.pushed) != 0 {
		t.Fatalf("closed job with no applicants: err=%v pushes=%d, want a clean no-op", err, len(push.pushed))
	}
}

func TestIngest_StoreDown_TransientErrorNotPermanent(t *testing.T) {
	uc, store, push := newUC()
	store.err = errors.New("connection refused")
	err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicProposalSubmitted, proposalPayload(t), "m")
	if err == nil || errors.Is(err, ErrPermanent) || !errors.Is(err, store.err) {
		t.Fatalf("got %v, want a wrapped store error that is not permanent (so the consumer retries)", err)
	}
	if len(push.pushed) != 0 {
		t.Fatal("nothing may be pushed when the insert failed")
	}
}

func TestList_LimitOutOfRange_ErrValidation(t *testing.T) {
	uc, _, _ := newUC()
	for _, limit := range []int{-1, 51, 1000} {
		if _, err := uc.List(context.Background(), clientID, "", limit); !errors.Is(err, ErrValidation) {
			t.Errorf("limit %d: got %v, want ErrValidation", limit, err)
		}
	}
}

func TestList_BadCursor_ErrValidation(t *testing.T) {
	uc, _, _ := newUC()
	raw := func(s string) string { return base64.RawURLEncoding.EncodeToString([]byte(s)) }
	for _, cursor := range []string{
		"!!!",
		raw("not-a-cursor"),
		raw("2026-10-19T10:00:00Z|nope"),
		raw("yesterday|" + uuid.NewString()),
	} {
		if _, err := uc.List(context.Background(), clientID, cursor, 20); !errors.Is(err, ErrValidation) {
			t.Errorf("cursor %q: got %v, want ErrValidation", cursor, err)
		}
	}
}

func TestList_DefaultLimit_AsksStoreForOneExtraRow(t *testing.T) {
	uc, store, _ := newUC()
	if _, err := uc.List(context.Background(), clientID, "", 0); err != nil {
		t.Fatal(err)
	}
	if store.gotLimit != 21 {
		t.Fatalf("store asked for %d rows, want 21 (default 20 + 1 to detect a next page)", store.gotLimit)
	}
}

func TestList_Paging_NextCursorOnlyWhenMoreRows(t *testing.T) {
	uc, store, _ := newUC()
	for i := 0; i < 5; i++ {
		if _, err := store.InsertMany(context.Background(), []entity.Notification{
			{RecipientID: clientID, Kind: "job.closed", SourceEventID: fmt.Sprint(i)},
		}); err != nil {
			t.Fatal(err)
		}
	}
	page, err := uc.List(context.Background(), clientID, "", 3)
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 3 || page.NextCursor == "" || page.UnreadCount != 5 {
		t.Fatalf("page 1: %d items, cursor %q, unread %d; want 3 items, a cursor, 5 unread", len(page.Items), page.NextCursor, page.UnreadCount)
	}
	cur, err := decodeCursor(page.NextCursor)
	if err != nil || cur.ID != page.Items[2].ID || !cur.At.Equal(page.Items[2].CreatedAt) {
		t.Fatalf("cursor must point at the last item shown: %+v, %v", cur, err)
	}
	if _, err := uc.List(context.Background(), clientID, page.NextCursor, 3); err != nil || store.gotAfter == nil || store.gotAfter.ID != page.Items[2].ID {
		t.Fatalf("the decoded cursor must reach the store, got %+v, %v", store.gotAfter, err)
	}
	all, err := uc.List(context.Background(), clientID, "", 5)
	if err != nil || len(all.Items) != 5 || all.NextCursor != "" {
		t.Fatalf("exactly one page: %d items, cursor %q, %v; want 5 and no cursor", len(all.Items), all.NextCursor, err)
	}
}

func TestList_Empty_ItemsIsEmptyArrayNotNull(t *testing.T) {
	uc, _, _ := newUC()
	page, err := uc.List(context.Background(), clientID, "", 20)
	if err != nil || page.Items == nil || len(page.Items) != 0 {
		t.Fatalf("got %+v, %v; want a non-nil empty slice so the JSON says []", page, err)
	}
}

func TestList_StoreError_Wrapped(t *testing.T) {
	uc, store, _ := newUC()
	store.err = errors.New("boom")
	if _, err := uc.List(context.Background(), clientID, "", 20); !errors.Is(err, store.err) {
		t.Fatalf("got %v, want the store error wrapped", err)
	}
}

func TestMarkRead_OthersNotification_ErrNotFound(t *testing.T) {
	uc, store, _ := newUC()
	rows, _ := store.InsertMany(context.Background(), []entity.Notification{{RecipientID: clientID, Kind: "job.closed", SourceEventID: "a"}})
	if _, err := uc.MarkRead(context.Background(), freelA, rows[0].ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("someone else's id: got %v, want ErrNotFound", err)
	}
	if _, err := uc.MarkRead(context.Background(), clientID, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id: got %v, want ErrNotFound", err)
	}
}

func TestMarkRead_Own_ReturnsReadNotification(t *testing.T) {
	uc, store, _ := newUC()
	rows, _ := store.InsertMany(context.Background(), []entity.Notification{{RecipientID: clientID, Kind: "job.closed", SourceEventID: "a"}})
	n, err := uc.MarkRead(context.Background(), clientID, rows[0].ID)
	if err != nil || n.ReadAt == nil || n.ID != rows[0].ID {
		t.Fatalf("got %+v, %v", n, err)
	}
	if time.Since(store.gotNow) > time.Minute || store.gotNow.IsZero() {
		t.Fatalf("read time %v is not now", store.gotNow)
	}
}

func TestMarkRead_StoreError_Wrapped(t *testing.T) {
	uc, store, _ := newUC()
	store.err = errors.New("boom")
	if _, err := uc.MarkRead(context.Background(), clientID, uuid.New()); !errors.Is(err, store.err) || errors.Is(err, ErrNotFound) {
		t.Fatalf("got %v, want the store error, not ErrNotFound", err)
	}
}

func TestMarkAllRead_CountsOnlyUnreadOfCaller(t *testing.T) {
	uc, store, _ := newUC()
	_, _ = store.InsertMany(context.Background(), []entity.Notification{
		{RecipientID: clientID, Kind: "job.closed", SourceEventID: "a"},
		{RecipientID: clientID, Kind: "job.closed", SourceEventID: "b"},
		{RecipientID: freelA, Kind: "job.closed", SourceEventID: "c"},
	})
	if n, err := uc.MarkAllRead(context.Background(), clientID); err != nil || n != 2 {
		t.Fatalf("got %d, %v; want 2", n, err)
	}
	if n, err := uc.MarkAllRead(context.Background(), clientID); err != nil || n != 0 {
		t.Fatalf("second call: got %d, %v; want 0", n, err)
	}
	store.err = errors.New("boom")
	if _, err := uc.MarkAllRead(context.Background(), clientID); !errors.Is(err, store.err) {
		t.Fatalf("got %v, want the store error wrapped", err)
	}
}

// A job with 300 applicants closes in one event (spec section 5: 300 is the tested size).
// Needs the schema of migration 0001 in the database at TEST_DATABASE_URL.
func TestIngest_300Recipients_AllInserted(t *testing.T) {
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	push := &countingPusher{}
	uc := NewNotificationUsecase(repository.NewStore(pool), push)

	applicants := make([]uuid.UUID, 300)
	for i := range applicants {
		applicants[i] = uuid.New()
	}
	body := closedPayload(t, "owner", "", applicants)
	msgID := uuid.NewString()
	for i := 0; i < 2; i++ { // the second delivery is a redelivery
		if err := uc.Ingest(ctx, ExchangePlatformEvents, TopicJobClosed, body, msgID); err != nil {
			t.Fatalf("delivery %d: %v", i+1, err)
		}
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications WHERE source_event_id = $1`, msgID).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 300 || len(push.pushed) != 300 {
		t.Fatalf("rows=%d pushes=%d, want 300 and 300 (the redelivery inserts and pushes nothing)", n, len(push.pushed))
	}
}

func TestIngest_BoardChanged_NoStoredNotification_SignalPushed(t *testing.T) {
	uc, store, push := newUC()
	store.err = errors.New("must not be called") // nothing is stored for a board signal
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	body := dot1Payload(t, map[string]any{"contract_id": contractID, "recipient_ids": []uuid.UUID{clientID, freelA}})
	if err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicBoardChanged, body, "outbox-9"); err != nil {
		t.Fatal(err)
	}
	if len(store.rows) != 0 || len(push.pushed) != 0 {
		t.Fatalf("stored %d, pushed %d notifications; want none", len(store.rows), len(push.pushed))
	}
	if len(push.signals) != 2 || push.signals[0].RecipientID != clientID || push.signals[1].RecipientID != freelA ||
		push.signals[0].ContractID != contractID || push.signals[0].Type != "board.changed" {
		t.Fatalf("signals = %+v", push.signals)
	}
	// a bad payload is permanent and signals nothing
	if err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicBoardChanged, []byte(`{"recipient_ids":[]}`), "m"); !errors.Is(err, ErrPermanent) {
		t.Fatalf("no contract_id: %v", err)
	}
}
