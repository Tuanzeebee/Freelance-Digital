package usecase

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
)

const (
	defaultLimit = 20
	maxLimit     = 50
)

// Store is the persistence NotificationUsecase needs; *repository.Store satisfies it.
type Store interface {
	InsertMany(ctx context.Context, ns []entity.Notification) ([]entity.Notification, error)
	List(ctx context.Context, recipient uuid.UUID, after *repository.Cursor, limit int) ([]entity.Notification, error)
	UnreadCount(ctx context.Context, recipient uuid.UUID) (int, error)
	MarkRead(ctx context.Context, recipient, id uuid.UUID, now time.Time) (*entity.Notification, error)
	MarkAllRead(ctx context.Context, recipient uuid.UUID, now time.Time) (int, error)
}

// Pusher delivers a freshly stored notification to the recipient's live sockets. It has no error
// result: the row is already saved, so a failed push only costs the realtime nudge (spec D9).
type Pusher interface {
	Push(ctx context.Context, n entity.Notification)
	// Signal delivers a live message that is not stored (a board changed); like Push it cannot fail.
	Signal(ctx context.Context, s Signal)
}

// Page is one page of a user's notifications, newest first.
type Page struct {
	Items       []entity.Notification `json:"items"`
	NextCursor  string                `json:"next_cursor,omitempty"`
	UnreadCount int                   `json:"unread_count"`
}

// NotificationUsecase stores notifications from events and serves them to their recipient.
type NotificationUsecase struct {
	store Store
	push  Pusher

	cleanup        AccountCleanupStore
	cleanupBlob    AttachmentBlob
	cleanupBuckets []string
}

// NewNotificationUsecase returns a NotificationUsecase.
func NewNotificationUsecase(store Store, push Pusher) *NotificationUsecase {
	return &NotificationUsecase{store: store, push: push}
}

// Ingest stores the notifications of one event and pushes the ones that are new. It is idempotent:
// a redelivered event inserts nothing and pushes nothing. An ErrPermanent result means the event is
// unusable; any other error means the store failed and the delivery should be retried.
func (u *NotificationUsecase) Ingest(ctx context.Context, exchange, routingKey string, payload []byte, messageID string) error {
	if isAccountEvent(routingKey) {
		return u.applyAccountEvent(ctx, routingKey, payload)
	}
	ns, err := BuildNotifications(exchange, routingKey, payload, messageID)
	if err != nil {
		return fmt.Errorf("usecase.Ingest: %w", err)
	}
	// signals are not stored, so a redelivered event signals again; the screen just reloads once more
	sigs, err := BuildSignals(exchange, routingKey, payload)
	if err != nil {
		return fmt.Errorf("usecase.Ingest: %w", err)
	}
	for _, s := range sigs {
		u.push.Signal(ctx, s)
	}
	if len(ns) == 0 {
		return nil
	}
	inserted, err := u.store.InsertMany(ctx, ns)
	if err != nil {
		return fmt.Errorf("usecase.Ingest: %w", err)
	}
	for _, n := range inserted {
		u.push.Push(ctx, n)
	}
	return nil
}

// List returns one page of the recipient's notifications. limit 0 means 20; anything outside 1-50
// or a cursor that List did not issue is ErrValidation.
func (u *NotificationUsecase) List(ctx context.Context, recipient uuid.UUID, cursor string, limit int) (*Page, error) {
	if limit == 0 {
		limit = defaultLimit
	}
	if limit < 1 || limit > maxLimit {
		return nil, fmt.Errorf("usecase.List: %w: limit must be between 1 and %d", ErrValidation, maxLimit)
	}
	var after *repository.Cursor
	if cursor != "" {
		c, err := decodeCursor(cursor)
		if err != nil {
			return nil, fmt.Errorf("usecase.List: %w: invalid cursor", ErrValidation)
		}
		after = c
	}
	// one row more than the page tells whether there is a next page
	rows, err := u.store.List(ctx, recipient, after, limit+1)
	if err != nil {
		return nil, fmt.Errorf("usecase.List: %w", err)
	}
	page := &Page{Items: rows}
	if len(rows) > limit {
		page.Items = rows[:limit]
		last := rows[limit-1]
		page.NextCursor = encodeCursor(&repository.Cursor{At: last.CreatedAt, ID: last.ID})
	}
	if page.Items == nil {
		page.Items = []entity.Notification{}
	}
	if page.UnreadCount, err = u.store.UnreadCount(ctx, recipient); err != nil {
		return nil, fmt.Errorf("usecase.List: %w", err)
	}
	return page, nil
}

// MarkRead marks one of the recipient's notifications read and returns it. Reading it again keeps
// the first read time. A notification that does not exist or belongs to someone else is ErrNotFound.
func (u *NotificationUsecase) MarkRead(ctx context.Context, recipient, id uuid.UUID) (*entity.Notification, error) {
	n, err := u.store.MarkRead(ctx, recipient, id, time.Now().UTC())
	if errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("usecase.MarkRead: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("usecase.MarkRead: %w", err)
	}
	return n, nil
}

// MarkAllRead marks every unread notification of the recipient read and returns how many changed.
func (u *NotificationUsecase) MarkAllRead(ctx context.Context, recipient uuid.UUID) (int, error) {
	n, err := u.store.MarkAllRead(ctx, recipient, time.Now().UTC())
	if err != nil {
		return 0, fmt.Errorf("usecase.MarkAllRead: %w", err)
	}
	return n, nil
}

// The cursor is the (created_at, id) of the last item of a page, as "RFC3339Nano|uuid" in
// unpadded URL-safe base64, so it can go in a query string as is.

func encodeCursor(c *repository.Cursor) string {
	return base64.RawURLEncoding.EncodeToString([]byte(c.At.UTC().Format(time.RFC3339Nano) + "|" + c.ID.String()))
}

func decodeCursor(s string) (*repository.Cursor, error) {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, err
	}
	at, id, ok := strings.Cut(string(raw), "|")
	if !ok {
		return nil, errors.New("cursor has no separator")
	}
	t, err := time.Parse(time.RFC3339Nano, at)
	if err != nil {
		return nil, err
	}
	uid, err := uuid.Parse(id)
	if err != nil {
		return nil, err
	}
	return &repository.Cursor{At: t, ID: uid}, nil
}
