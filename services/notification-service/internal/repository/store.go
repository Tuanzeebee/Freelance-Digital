// Package repository is notification-service's only Postgres access (schema notification).
// Hand-written pgx like job-service: the usecase never sees SQL.
package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
)

// ErrNotFound is returned when a notification does not exist or is not the caller's.
var ErrNotFound = errors.New("not found")

// Store reads and writes notification.notifications. The table accepts no change except read_at
// going from NULL to a value (migration 0001), so there is no update or delete here.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// Cursor is a keyset position: the (created_at, id) of the last row of the previous page. A nil
// *Cursor means the first page.
type Cursor struct {
	At time.Time
	ID uuid.UUID
}

const columns = `id, recipient_id, kind, data, source_event_id, created_at, read_at`

func scan(row pgx.Row) (*entity.Notification, error) {
	var n entity.Notification
	if err := row.Scan(&n.ID, &n.RecipientID, &n.Kind, &n.Data, &n.SourceEventID, &n.CreatedAt, &n.ReadAt); err != nil {
		return nil, err
	}
	return &n, nil
}

func collect(rows pgx.Rows) ([]entity.Notification, error) {
	defer rows.Close()
	var out []entity.Notification
	for rows.Next() {
		n, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *n)
	}
	return out, rows.Err()
}

// InsertMany inserts the notifications in one statement and returns only the rows it created: a
// row whose (source_event_id, recipient_id) already exists is skipped, which is what makes a
// redelivered event harmless. The arrays travel as text and are cast in SQL; id and created_at
// come from the table defaults.
func (s *Store) InsertMany(ctx context.Context, ns []entity.Notification) ([]entity.Notification, error) {
	if len(ns) == 0 {
		return nil, nil
	}
	recipients, kinds, data, sources := make([]string, len(ns)), make([]string, len(ns)), make([]string, len(ns)), make([]string, len(ns))
	for i, n := range ns {
		d := n.Data
		if d == nil {
			d = map[string]any{}
		}
		b, err := json.Marshal(d)
		if err != nil {
			return nil, fmt.Errorf("repository.InsertMany: marshal data: %w", err)
		}
		recipients[i], kinds[i], data[i], sources[i] = n.RecipientID.String(), n.Kind, string(b), n.SourceEventID
	}
	rows, err := s.pool.Query(ctx, `
		INSERT INTO notification.notifications (recipient_id, kind, data, source_event_id)
		SELECT r::uuid, k, d::jsonb, s
		FROM unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS t(r, k, d, s)
		ON CONFLICT (source_event_id, recipient_id) DO NOTHING
		RETURNING `+columns, recipients, kinds, data, sources)
	if err != nil {
		return nil, fmt.Errorf("repository.InsertMany: %w", err)
	}
	out, err := collect(rows)
	if err != nil {
		return nil, fmt.Errorf("repository.InsertMany: %w", err)
	}
	return out, nil
}

const listFirst = `SELECT ` + columns + ` FROM notification.notifications
	WHERE recipient_id = $1
	ORDER BY created_at DESC, id DESC LIMIT $2`

const listAfter = `SELECT ` + columns + ` FROM notification.notifications
	WHERE recipient_id = $1 AND (created_at, id) < ($2, $3)
	ORDER BY created_at DESC, id DESC LIMIT $4`

// List returns up to limit of the recipient's notifications, newest first, starting after the
// cursor (nil for the first page).
func (s *Store) List(ctx context.Context, recipient uuid.UUID, after *Cursor, limit int) ([]entity.Notification, error) {
	var rows pgx.Rows
	var err error
	if after == nil {
		rows, err = s.pool.Query(ctx, listFirst, recipient, limit)
	} else {
		rows, err = s.pool.Query(ctx, listAfter, recipient, after.At, after.ID, limit)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.List: %w", err)
	}
	out, err := collect(rows)
	if err != nil {
		return nil, fmt.Errorf("repository.List: %w", err)
	}
	return out, nil
}

// UnreadCount counts the recipient's unread notifications.
func (s *Store) UnreadCount(ctx context.Context, recipient uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx,
		`SELECT count(*) FROM notification.notifications WHERE recipient_id = $1 AND read_at IS NULL`, recipient).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("repository.UnreadCount: %w", err)
	}
	return n, nil
}

// MarkRead sets read_at to now on one of the recipient's notifications and returns it. A row that
// is already read keeps its first read_at. It is two statements, not one with a CTE: a second
// concurrent call must read the row after the first one's update, and a CTE would read it from
// the snapshot taken before that.
func (s *Store) MarkRead(ctx context.Context, recipient, id uuid.UUID, now time.Time) (*entity.Notification, error) {
	if _, err := s.pool.Exec(ctx,
		`UPDATE notification.notifications SET read_at = $3 WHERE id = $1 AND recipient_id = $2 AND read_at IS NULL`,
		id, recipient, now); err != nil {
		return nil, fmt.Errorf("repository.MarkRead: %w", err)
	}
	n, err := scan(s.pool.QueryRow(ctx,
		`SELECT `+columns+` FROM notification.notifications WHERE id = $1 AND recipient_id = $2`, id, recipient))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("repository.MarkRead: %w", err)
	}
	return n, nil
}

// MarkAllRead sets read_at to now on every unread notification of the recipient and returns how
// many it changed.
func (s *Store) MarkAllRead(ctx context.Context, recipient uuid.UUID, now time.Time) (int, error) {
	tag, err := s.pool.Exec(ctx,
		`UPDATE notification.notifications SET read_at = $2 WHERE recipient_id = $1 AND read_at IS NULL`, recipient, now)
	if err != nil {
		return 0, fmt.Errorf("repository.MarkAllRead: %w", err)
	}
	return int(tag.RowsAffected()), nil
}
