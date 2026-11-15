package repository

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
)

// These tests need Postgres with migration 0001 applied at TEST_DATABASE_URL (a disposable one,
// never the dev stack) and skip without it. Every test uses fresh recipient ids, so they share
// the database without touching each other's rows (the table cannot be cleaned: it is
// append-only). TestMigration0001_DownWithRows_Refuses makes its own database instead.

func testURL(t *testing.T) string {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	return raw
}

func testStore(t *testing.T) *Store {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), testURL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return NewStore(pool)
}

func note(recipient uuid.UUID, sourceID string) entity.Notification {
	return entity.Notification{
		RecipientID: recipient, Kind: "job.closed", SourceEventID: sourceID,
		Data: map[string]any{"job_id": uuid.NewString(), "job_title": "Landing page"},
	}
}

func mustInsert(t *testing.T, s *Store, ns ...entity.Notification) []entity.Notification {
	t.Helper()
	got, err := s.InsertMany(context.Background(), ns)
	if err != nil {
		t.Fatal(err)
	}
	return got
}

func pgCode(err error) string {
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		return pe.Code
	}
	return ""
}

func TestStore_InsertMany_SameEventTwice_OneRow(t *testing.T) {
	s, who := testStore(t), uuid.New()
	first := mustInsert(t, s, note(who, "evt-1"))
	if len(first) != 1 || first[0].ID == uuid.Nil || first[0].RecipientID != who || first[0].CreatedAt.IsZero() || first[0].ReadAt != nil {
		t.Fatalf("first insert returned %+v", first)
	}
	if first[0].Data["job_title"] != "Landing page" {
		t.Fatalf("data did not round trip: %v", first[0].Data)
	}
	if again := mustInsert(t, s, note(who, "evt-1")); len(again) != 0 {
		t.Fatalf("a redelivered event must insert nothing, got %+v", again)
	}
	// the same event for another recipient is a different row; a new event for the same one too
	if got := mustInsert(t, s, note(uuid.New(), "evt-1"), note(who, "evt-2")); len(got) != 2 {
		t.Fatalf("got %d rows, want 2", len(got))
	}
	var n int
	if err := s.pool.QueryRow(context.Background(), `SELECT count(*) FROM notification.notifications WHERE recipient_id = $1`, who).Scan(&n); err != nil || n != 2 {
		t.Fatalf("recipient has %d rows (%v), want 2", n, err)
	}
}

func TestStore_InsertMany_DuplicatesInOneBatch_OneRow(t *testing.T) {
	s, who := testStore(t), uuid.New()
	if got := mustInsert(t, s, note(who, "evt"), note(who, "evt")); len(got) != 1 {
		t.Fatalf("got %d rows, want 1", len(got))
	}
	if got := mustInsert(t, s); len(got) != 0 {
		t.Fatalf("an empty batch must insert nothing, got %d", len(got))
	}
}

func TestStore_InsertMany_BadKind_Rejected(t *testing.T) {
	s := testStore(t)
	n := note(uuid.New(), "evt")
	n.Kind = "NotAKind"
	if _, err := s.InsertMany(context.Background(), []entity.Notification{n}); pgCode(err) != "23514" {
		t.Fatalf("got %v, want a check violation (23514)", err)
	}
}

func TestStore_List_KeysetNewestFirstNoOverlap(t *testing.T) {
	s, who, ctx := testStore(t), uuid.New(), context.Background()
	var insertOrder []uuid.UUID
	for i := 0; i < 45; i++ { // one statement each, so created_at rises
		insertOrder = append(insertOrder, mustInsert(t, s, note(who, fmt.Sprint("evt-", i)))[0].ID)
	}
	var seen []uuid.UUID
	var after *Cursor
	var sizes []int
	for page := 0; page < 5; page++ {
		rows, err := s.List(ctx, who, after, 20)
		if err != nil {
			t.Fatal(err)
		}
		sizes = append(sizes, len(rows))
		if len(rows) == 0 {
			break
		}
		for _, r := range rows {
			seen = append(seen, r.ID)
		}
		last := rows[len(rows)-1]
		after = &Cursor{At: last.CreatedAt, ID: last.ID}
	}
	if fmt.Sprint(sizes) != "[20 20 5 0]" {
		t.Fatalf("page sizes %v, want [20 20 5 0]", sizes)
	}
	if len(seen) != 45 {
		t.Fatalf("saw %d rows, want 45", len(seen))
	}
	for i, id := range seen { // newest first, no repeats
		if want := insertOrder[44-i]; id != want {
			t.Fatalf("position %d is %s, want %s", i, id, want)
		}
	}
}

// Rows inserted by one statement share created_at; the id breaks the tie so paging neither
// repeats nor skips.
func TestStore_List_SameTimestamp_TieBrokenByID(t *testing.T) {
	s, who, ctx := testStore(t), uuid.New(), context.Background()
	batch := make([]entity.Notification, 25)
	for i := range batch {
		batch[i] = note(who, fmt.Sprint("evt-", i))
	}
	mustInsert(t, s, batch...)
	seen := map[uuid.UUID]bool{}
	var after *Cursor
	for {
		rows, err := s.List(ctx, who, after, 10)
		if err != nil {
			t.Fatal(err)
		}
		if len(rows) == 0 {
			break
		}
		for _, r := range rows {
			if seen[r.ID] {
				t.Fatalf("row %s came twice", r.ID)
			}
			seen[r.ID] = true
		}
		last := rows[len(rows)-1]
		after = &Cursor{At: last.CreatedAt, ID: last.ID}
	}
	if len(seen) != 25 {
		t.Fatalf("saw %d rows, want 25", len(seen))
	}
}

func TestStore_List_OnlyOwnRows(t *testing.T) {
	s, a, b := testStore(t), uuid.New(), uuid.New()
	mustInsert(t, s, note(a, "evt"), note(b, "evt"))
	rows, err := s.List(context.Background(), a, nil, 50)
	if err != nil || len(rows) != 1 || rows[0].RecipientID != a {
		t.Fatalf("got %+v, %v; want only a's row", rows, err)
	}
}

func TestStore_MarkRead_OthersNotification_NotFound(t *testing.T) {
	s, owner, other := testStore(t), uuid.New(), uuid.New()
	n := mustInsert(t, s, note(owner, "evt"))[0]
	if _, err := s.MarkRead(context.Background(), other, n.ID, time.Now()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another user's id: got %v, want ErrNotFound", err)
	}
	if _, err := s.MarkRead(context.Background(), owner, uuid.New(), time.Now()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id: got %v, want ErrNotFound", err)
	}
	var readAt *time.Time
	if err := s.pool.QueryRow(context.Background(), `SELECT read_at FROM notification.notifications WHERE id = $1`, n.ID).Scan(&readAt); err != nil || readAt != nil {
		t.Fatalf("the failed attempts must leave the row unread: %v, %v", readAt, err)
	}
}

func TestStore_MarkRead_Twice_KeepsFirstReadAt(t *testing.T) {
	s, who, ctx := testStore(t), uuid.New(), context.Background()
	n := mustInsert(t, s, note(who, "evt"))[0]
	first := time.Now().UTC().Truncate(time.Microsecond)
	got, err := s.MarkRead(ctx, who, n.ID, first)
	if err != nil || got.ReadAt == nil || !got.ReadAt.Equal(first) {
		t.Fatalf("first read: %+v, %v; want read_at %v", got, err, first)
	}
	got, err = s.MarkRead(ctx, who, n.ID, first.Add(time.Hour))
	if err != nil || got.ReadAt == nil || !got.ReadAt.Equal(first) {
		t.Fatalf("second read: %+v, %v; want the first read_at %v kept", got, err, first)
	}
	if got.Kind != "job.closed" || got.Data["job_title"] != "Landing page" {
		t.Fatalf("MarkRead must return the whole notification, got %+v", got)
	}
}

func TestStore_UnreadCount_AfterMarkAllRead_Zero(t *testing.T) {
	s, who, other, ctx := testStore(t), uuid.New(), uuid.New(), context.Background()
	mustInsert(t, s, note(who, "a"), note(who, "b"), note(who, "c"), note(other, "a"))
	if n, err := s.UnreadCount(ctx, who); err != nil || n != 3 {
		t.Fatalf("unread = %d, %v; want 3", n, err)
	}
	one := mustInsert(t, s, note(who, "d"))[0]
	if _, err := s.MarkRead(ctx, who, one.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	if n, err := s.UnreadCount(ctx, who); err != nil || n != 3 {
		t.Fatalf("unread after one read = %d, %v; want 3", n, err)
	}
	if n, err := s.MarkAllRead(ctx, who, time.Now()); err != nil || n != 3 {
		t.Fatalf("MarkAllRead updated %d, %v; want the 3 unread ones", n, err)
	}
	if n, err := s.UnreadCount(ctx, who); err != nil || n != 0 {
		t.Fatalf("unread after MarkAllRead = %d, %v; want 0", n, err)
	}
	if n, err := s.UnreadCount(ctx, other); err != nil || n != 1 {
		t.Fatalf("another user's unread = %d, %v; MarkAllRead must not touch it", n, err)
	}
	if n, err := s.MarkAllRead(ctx, who, time.Now()); err != nil || n != 0 {
		t.Fatalf("second MarkAllRead updated %d, %v; want 0", n, err)
	}
}

// D6: the only change the table accepts is read_at going from NULL to a value.
func TestStore_Trigger_UpdateOtherColumn_Rejected(t *testing.T) {
	s, who, ctx := testStore(t), uuid.New(), context.Background()
	n := mustInsert(t, s, note(who, "evt"))[0]
	for _, set := range []string{
		`kind = 'job.removed_by_moderation'`,
		`data = '{"job_title": "edited"}'`,
		`recipient_id = gen_random_uuid()`,
		`source_event_id = 'other'`,
		`created_at = created_at + interval '1 hour'`,
		`id = gen_random_uuid()`,
		`kind = 'job.removed_by_moderation', read_at = now()`, // read_at is allowed, the rest is not
	} {
		if _, err := s.pool.Exec(ctx, `UPDATE notification.notifications SET `+set+` WHERE id = $1`, n.ID); pgCode(err) != "55000" {
			t.Errorf("SET %s: got %v, want SQLSTATE 55000", set, err)
		}
	}
	if _, err := s.pool.Exec(ctx, `UPDATE notification.notifications SET read_at = now() WHERE id = $1`, n.ID); err != nil {
		t.Fatalf("setting read_at once must work: %v", err)
	}
}

func TestStore_Trigger_ReadAtChangedAgain_Rejected(t *testing.T) {
	s, who, ctx := testStore(t), uuid.New(), context.Background()
	n := mustInsert(t, s, note(who, "evt"))[0]
	if _, err := s.MarkRead(ctx, who, n.ID, time.Now()); err != nil {
		t.Fatal(err)
	}
	for _, set := range []string{`read_at = NULL`, `read_at = now() + interval '1 hour'`} {
		if _, err := s.pool.Exec(ctx, `UPDATE notification.notifications SET `+set+` WHERE id = $1`, n.ID); pgCode(err) != "55000" {
			t.Errorf("SET %s on a read row: got %v, want SQLSTATE 55000", set, err)
		}
	}
	// unread -> unread is a change of nothing the table allows either
	m := mustInsert(t, s, note(who, "evt-2"))[0]
	if _, err := s.pool.Exec(ctx, `UPDATE notification.notifications SET read_at = NULL WHERE id = $1`, m.ID); pgCode(err) != "55000" {
		t.Errorf("no-op update: got %v, want SQLSTATE 55000", err)
	}
}

func TestStore_Trigger_Delete_Rejected(t *testing.T) {
	s, who, ctx := testStore(t), uuid.New(), context.Background()
	n := mustInsert(t, s, note(who, "evt"))[0]
	if _, err := s.pool.Exec(ctx, `DELETE FROM notification.notifications WHERE id = $1`, n.ID); pgCode(err) != "55000" {
		t.Fatalf("got %v, want SQLSTATE 55000", err)
	}
	if rows, err := s.List(ctx, who, nil, 10); err != nil || len(rows) != 1 {
		t.Fatalf("the row must survive: %d rows, %v", len(rows), err)
	}
}

func TestStore_Trigger_Truncate_Rejected(t *testing.T) {
	s, ctx := testStore(t), context.Background()
	if _, err := s.pool.Exec(ctx, `TRUNCATE notification.notifications`); pgCode(err) != "55000" {
		t.Fatalf("got %v, want SQLSTATE 55000", err)
	}
}

// migrate runs one migration file the way golang-migrate does, minus its version table. The
// simple protocol makes the file one implicit transaction, so a RAISE rolls everything back.
func migrate(pool *pgxpool.Pool, dir string) error {
	files, err := filepath.Glob(filepath.Join("..", "..", "migrations", "0001_*."+dir+".sql"))
	if err != nil || len(files) != 1 {
		return fmt.Errorf("0001 %s: found %v (%v)", dir, files, err)
	}
	sql, err := os.ReadFile(files[0])
	if err != nil {
		return err
	}
	_, err = pool.Exec(context.Background(), string(sql))
	return err
}

func TestMigration0001_DownWithRows_Refuses(t *testing.T) {
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, testURL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	name := "mig_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	if _, err := admin.Exec(ctx, `CREATE DATABASE `+name); err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(testURL(t))
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(context.Background(), `DROP DATABASE IF EXISTS `+name+` WITH (FORCE)`)
	})
	exists := func() bool {
		var ok bool
		if err := pool.QueryRow(ctx, `SELECT to_regclass('notification.notifications') IS NOT NULL`).Scan(&ok); err != nil {
			t.Fatal(err)
		}
		return ok
	}

	if err := migrate(pool, "up"); err != nil {
		t.Fatalf("up: %v", err)
	}
	if err := migrate(pool, "down"); err != nil || exists() {
		t.Fatalf("down on an empty table: err=%v, table still there=%v; want it dropped", err, exists())
	}

	if err := migrate(pool, "up"); err != nil {
		t.Fatalf("up again: %v", err)
	}
	if _, err := NewStore(pool).InsertMany(ctx, []entity.Notification{note(uuid.New(), "evt")}); err != nil {
		t.Fatal(err)
	}
	err = migrate(pool, "down")
	if err == nil || !strings.Contains(err.Error(), "refusing to roll back") {
		t.Fatalf("down with a row: got %v, want a refusal", err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("the refused rollback must keep the row: n=%d, %v", n, err)
	}
}

// Billing kinds are their routing keys, and two of them have three segments (ADR-048 §8).
func TestStore_InsertMany_BillingKindWithThreeSegments_IsStored(t *testing.T) {
	s := testStore(t)
	n := note(uuid.New(), "evt-"+uuid.NewString())
	n.Kind, n.Data = "billing.subscription.activated", map[string]any{"plan": "plus"}
	if got := mustInsert(t, s, n); len(got) != 1 {
		t.Fatalf("inserted %d rows", len(got))
	}
}
