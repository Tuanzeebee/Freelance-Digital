package repository

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

// ADR-057: profile cards read many profiles with one ANY($1) query.
func TestProfileRepository_ListByAccountIDs_OneQueryForMany(t *testing.T) {
	pool := adminPool(t)
	ctx := context.Background()
	var ids []uuid.UUID
	for i := 0; i < 3; i++ {
		id := uuid.New()
		if _, err := pool.Exec(ctx, `INSERT INTO accounts(id,username,email) VALUES($1,$2,$3)`, id, id.String(), id.String()+"@example.com"); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO profiles(id,username) VALUES($1,$2)`, id, id.String()); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM profiles WHERE id = ANY($1)`, ids)
		_, _ = pool.Exec(context.Background(), `DELETE FROM accounts WHERE id = ANY($1)`, ids)
	})

	r := NewProfileRepository(pool)
	got, err := r.ListByAccountIDs(ctx, append([]uuid.UUID{uuid.New()}, ids...))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 3 {
		t.Fatalf("got %d profiles, want 3 (the unknown id is absent)", len(got))
	}
	for _, id := range ids {
		if got[id] == nil || got[id].Username != id.String() || got[id].Languages == nil {
			t.Fatalf("profile %s = %+v", id, got[id])
		}
	}
	empty, err := r.ListByAccountIDs(ctx, nil)
	if err != nil || len(empty) != 0 {
		t.Fatalf("empty ids = %v, %v", empty, err)
	}
}
