package repository

import (
	"context"
	"os"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// safetyStore runs on the database scripts/go-test.sh migrated; never point it at a real one.
func safetyStore(t *testing.T) (*Store, *pgxpool.Pool) {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return NewStore(pool), pool
}

func safetyAccount(t *testing.T, pool *pgxpool.Pool, name string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	username := name + id.String()[:8]
	if _, err := pool.Exec(context.Background(), `INSERT INTO accounts(id,username,display_name,email) VALUES($1,$2,$2,$3)`, id, username, username+"@example.test"); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestChatUsers_Blocked_ExcludedBothWays(t *testing.T) {
	s, pool := safetyStore(t)
	ctx := context.Background()
	me := safetyAccount(t, pool, "blockme")
	mine := safetyAccount(t, pool, "blockfirst")
	theirs := safetyAccount(t, pool, "blocksecond")
	free := safetyAccount(t, pool, "blockfree")
	if err := s.BlockChatUser(ctx, me, mine); err != nil {
		t.Fatal(err)
	}
	if err := s.BlockChatUser(ctx, theirs, me); err != nil {
		t.Fatal(err)
	}
	found := map[uuid.UUID]bool{}
	for _, q := range []string{"blockfirst", "blocksecond", "blockfree"} {
		out, err := s.ChatUsers(ctx, me, q)
		if err != nil {
			t.Fatal(err)
		}
		for _, u := range out {
			found[u.ID] = true
		}
	}
	if found[mine] || found[theirs] || !found[free] {
		t.Fatalf("found=%v", found)
	}
}

func TestChatConversation_ShowsBlockState(t *testing.T) {
	s, pool := safetyStore(t)
	ctx := context.Background()
	a, b := safetyAccount(t, pool, "convoa"), safetyAccount(t, pool, "convob")
	id, err := s.OpenChat(ctx, a, b)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.BlockChatUser(ctx, a, b); err != nil {
		t.Fatal(err)
	}
	mine, err := s.ChatConversation(ctx, a, id)
	if err != nil {
		t.Fatal(err)
	}
	theirs, err := s.ChatConversation(ctx, b, id)
	if err != nil {
		t.Fatal(err)
	}
	if !mine.BlockedByMe || mine.CanMessage {
		t.Fatalf("blocker view: %+v", mine)
	}
	if theirs.BlockedByMe || theirs.CanMessage {
		t.Fatalf("blocked view: %+v", theirs)
	}
	if err := s.UnblockChatUser(ctx, a, b); err != nil {
		t.Fatal(err)
	}
	if again, err := s.ChatConversation(ctx, b, id); err != nil || !again.CanMessage {
		t.Fatalf("after unblock: %+v %v", again, err)
	}
}

func TestSafetyReport_AdminViewHasNoEmail(t *testing.T) {
	s, pool := safetyStore(t)
	ctx := context.Background()
	reporter, target := safetyAccount(t, pool, "reporter"), safetyAccount(t, pool, "reported")
	r := entity.SafetyReport{ID: uuid.New(), ReporterID: reporter, TargetKind: entity.ReportUser, TargetID: target.String(), TargetAccountID: &target, Reason: "spam"}
	id, created, err := s.InsertSafetyReport(ctx, r)
	if err != nil || !created {
		t.Fatal(created, err)
	}
	r.ID = uuid.New()
	again, created, err := s.InsertSafetyReport(ctx, r)
	if err != nil || created || again != id {
		t.Fatalf("again=%v created=%v err=%v", again, created, err)
	}
	var reason string
	if err := pool.QueryRow(ctx, `SELECT reason FROM admin_read.safety_reports WHERE id=$1`, id).Scan(&reason); err != nil {
		t.Fatal(err)
	}
	if reason != "spam" {
		t.Fatal(reason)
	}
	var columns int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns
 WHERE table_schema='admin_read' AND table_name='safety_reports' AND column_name ILIKE '%email%'`).Scan(&columns); err != nil {
		t.Fatal(err)
	}
	if columns != 0 {
		t.Fatal("the view exposes an email column")
	}
}
