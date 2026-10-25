package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"testing"
	"time"
)

type seenFake struct {
	calls int
	err   error
}

func (f *seenFake) Seen(context.Context, uuid.UUID, time.Time) error { f.calls++; return f.err }
func TestPresenceSeen_ValidationAndPersistence(t *testing.T) {
	f := &seenFake{}
	u := NewPresenceUsecase(f)
	ctx := context.Background()
	for _, body := range []string{`{`, `{}`, `{"account_id":"bad"}`, `{"account_id":"00000000-0000-0000-0000-000000000001","at":"2999-01-01T00:00:00Z"}`} {
		if err := u.HandleSeen(ctx, []byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if f.calls != 0 {
		t.Fatal("invalid event persisted")
	}
	body, _ := json.Marshal(map[string]any{"account_id": uuid.New(), "at": time.Now().UTC()})
	if err := u.HandleSeen(ctx, body); err != nil || f.calls != 1 {
		t.Fatal("valid event rejected")
	}
	f.err = errors.New("db unavailable")
	if err := u.HandleSeen(ctx, body); !errors.Is(err, f.err) {
		t.Fatal("database error not propagated")
	}
}
