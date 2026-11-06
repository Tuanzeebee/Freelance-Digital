package repository

import (
	"context"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// CHAT_TEST_DATABASE_URL must point at a disposable DB, never the application DB.
func TestChatRepository_MembershipRetryPaginationAndRead(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	chatRepositoryMembershipRetryPaginationAndRead(t, ctx, pool, s)
}

// chatTestPool opens CHAT_TEST_DATABASE_URL (or skips) and brings it to the chat schema.
func chatTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	raw := os.Getenv("CHAT_TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("CHAT_TEST_DATABASE_URL not set")
		}
		t.Skip("CHAT_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var notificationTable bool
	if err = pool.QueryRow(ctx, `SELECT to_regclass('notification.notifications') IS NOT NULL`).Scan(&notificationTable); err != nil {
		t.Fatal(err)
	}
	if !notificationTable {
		migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0001_notifications.up.sql"))
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(migration)); err != nil {
			t.Fatal(err)
		}
	}
	// This suite owns its disposable database; production schemas are never touched.
	_, err = pool.Exec(ctx, `CREATE TABLE IF NOT EXISTS accounts(id uuid PRIMARY KEY,username text NOT NULL,display_name text,avatar_url text,deleted_at timestamptz,is_active boolean DEFAULT true,is_banned boolean DEFAULT false)`)
	if err != nil {
		t.Fatal(err)
	}
	sql, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0002_chat.up.sql"))
	if err != nil {
		t.Fatal(err)
	}
	var exists bool
	if err = pool.QueryRow(ctx, `SELECT to_regclass('chat.conversations') IS NOT NULL`).Scan(&exists); err != nil {
		t.Fatal(err)
	}
	if !exists {
		if _, err = pool.Exec(ctx, string(sql)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = pool.Exec(ctx, `CREATE TABLE IF NOT EXISTS account_wallets(wallet_address text PRIMARY KEY,account_id uuid NOT NULL REFERENCES accounts(id))`); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, `SELECT to_regprocedure('chat.normalized_search(text)') IS NOT NULL`).Scan(&exists); err != nil {
		t.Fatal(err)
	}
	if !exists {
		migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0004_chat_user_search.up.sql"))
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(migration)); err != nil {
			t.Fatal(err)
		}
	}
	// username is NULL until onboarding for accounts created by email (as in user-service).
	if _, err = pool.Exec(ctx, `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS last_seen_at timestamptz, ADD COLUMN IF NOT EXISTS avatar_url text, ALTER COLUMN username DROP NOT NULL`); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='chat' AND table_name='messages' AND column_name='context_kind')`).Scan(&exists); err != nil {
		t.Fatal(err)
	}
	if !exists {
		migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "0006_chat_context.up.sql"))
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(migration)); err != nil {
			t.Fatal(err)
		}
	}
	for _, m := range []struct{ probe, file string }{
		{`SELECT to_regclass('chat.attachments') IS NOT NULL`, "0008_chat_attachments.up.sql"},
		{`SELECT to_regclass('chat.calls') IS NOT NULL`, "0009_chat_calls.up.sql"},
	} {
		if err = pool.QueryRow(ctx, m.probe).Scan(&exists); err != nil {
			t.Fatal(err)
		}
		if !exists {
			migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", m.file))
			if err != nil {
				t.Fatal(err)
			}
			if _, err = pool.Exec(ctx, string(migration)); err != nil {
				t.Fatal(err)
			}
		}
	}
	return pool
}

func chatRepositoryMembershipRetryPaginationAndRead(t *testing.T, ctx context.Context, pool *pgxpool.Pool, s *Store) {
	var err error
	a, b, other := uuid.New(), uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{a, b, other} {
		if _, err = pool.Exec(ctx, `INSERT INTO accounts(id,username) VALUES($1,$2)`, id, id.String()); err != nil {
			t.Fatal(err)
		}
	}
	suffix := b.String()[:8]
	if _, err = pool.Exec(ctx, `UPDATE accounts SET display_name=$1 WHERE id IN ($2,$3,$4)`, "Nguyễn Minh Anh "+suffix, a, b, other); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `UPDATE accounts SET is_banned=true WHERE id=$1`, other); err != nil {
		t.Fatal(err)
	}
	for _, term := range []string{"minh " + suffix, "nguyen " + suffix, "Anh " + suffix} {
		users, err := s.ChatUsers(ctx, a, term)
		if err != nil || len(users) != 1 || users[0].ID != b {
			t.Fatalf("search %q: %+v %v", term, users, err)
		}
	}
	wallet := "0x" + strings.ReplaceAll(b.String(), "-", "") + "00000000"
	if _, err = pool.Exec(ctx, `INSERT INTO account_wallets(wallet_address,account_id) VALUES($1,$2)`, wallet, b); err != nil {
		t.Fatal(err)
	}
	users, err := s.ChatUsers(ctx, a, wallet)
	if err != nil || len(users) != 1 || users[0].ID != b {
		t.Fatalf("wallet search failed: %+v %v", users, err)
	}
	id, err := s.OpenChat(ctx, a, b)
	if err != nil {
		t.Fatal(err)
	}
	again, err := s.OpenChat(ctx, b, a)
	if err != nil || again != id {
		t.Fatal("duplicate conversation", err)
	}
	if _, err = s.ChatHistory(ctx, other, id, 0, nil); !errors.Is(err, ErrNotFound) {
		t.Fatal("outsider read", err)
	}
	if _, err = s.ChatConversation(ctx, other, id); !errors.Is(err, ErrNotFound) {
		t.Fatal("outsider read conversation details")
	}
	if detail, e := s.ChatConversation(ctx, a, id); e != nil || detail.ID != id || detail.Peer.ID != b {
		t.Fatal("conversation detail lookup failed", e)
	}
	if _, err = sendChat(s, ctx, other, id, uuid.New(), "bad", nil, ""); !errors.Is(err, ErrNotFound) {
		t.Fatal("outsider sent", err)
	}
	if err = s.ReadChat(ctx, other, id, 1); !errors.Is(err, ErrNotFound) {
		t.Fatal("outsider marked read", err)
	}
	client := uuid.New()
	m, err := sendChat(s, ctx, a, id, client, "hello", nil, "")
	if err != nil {
		t.Fatal(err)
	}
	retry, err := sendChat(s, ctx, a, id, client, "hello", nil, "")
	if err != nil || retry.ID != m.ID {
		t.Fatal("retry duplicated", err)
	}
	if m.Notification == nil || m.Notification.RecipientID != b || retry.Notification != nil {
		t.Fatal("notification recipient or retry incorrect")
	}
	var notices int
	if err = pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications WHERE recipient_id=$1 AND kind='chat.message' AND data->>'conversation_id'=$2`, b, id.String()).Scan(&notices); err != nil || notices != 1 {
		t.Fatal("retry duplicated bell notification", err)
	}
	if _, ok := m.Notification.Data["body"]; ok {
		t.Fatal("private message body exposed in bell")
	}
	if _, err = sendChat(s, ctx, a, id, client, "changed", nil, ""); !errors.Is(err, ErrChatConflict) {
		t.Fatal("conflicting retry accepted", err)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 55)
	for i := 0; i < 55; i++ {
		wg.Add(1)
		go func(n int) { defer wg.Done(); _, e := sendChat(s, ctx, a, id, uuid.New(), fmt.Sprint(n), nil, ""); errs <- e }(i)
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		if e != nil {
			t.Fatal(e)
		}
	}
	page, err := s.ChatHistory(ctx, b, id, 0, nil)
	if err != nil || len(page) != 50 || page[0].Sequence != 56 {
		t.Fatal("latest page", err)
	}
	older, err := s.ChatHistory(ctx, b, id, page[len(page)-1].Sequence, nil)
	if err != nil || len(older) != 6 {
		t.Fatal("older page", err)
	}
	chats, err := s.Chats(ctx, b, false)
	if err != nil || chats[0].Unread != 56 {
		t.Fatal("unread", err)
	}
	if err = s.ReadChat(ctx, b, id, 1); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications WHERE recipient_id=$1 AND read_at IS NULL AND data->>'conversation_id'=$2`, b, id.String()).Scan(&notices); err != nil || notices != 55 {
		t.Fatalf("partial read cleared future message notices: %d %v", notices, err)
	}
	if err = s.ReadChat(ctx, b, id, 56); err != nil {
		t.Fatal(err)
	}
	if err = s.ReadChat(ctx, b, id, 1); err != nil {
		t.Fatal(err)
	}
	chats, err = s.Chats(ctx, b, false)
	if err != nil || chats[0].Unread != 0 {
		t.Fatal("read went backwards", err)
	}
	if err = pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications WHERE recipient_id=$1 AND read_at IS NULL AND data->>'conversation_id'=$2`, b, id.String()).Scan(&notices); err != nil || notices != 0 {
		t.Fatal("reading chat left stale bell badge", err)
	}
}
