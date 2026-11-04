package usecase

import (
	"context"
	"errors"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"testing"
	"time"
)

type presenceFake struct {
	changed, claim                                           bool
	changeErr, claimErr, statesErr, errorPeers, errorPublish error
	released, published, pushed                              int
	states                                                   map[uuid.UUID]entity.PresenceState
	peer, conversation                                       uuid.UUID
}

func (f *presenceFake) Change(context.Context, uuid.UUID, string, time.Time, bool) (bool, error) {
	return f.changed, f.changeErr
}
func (f *presenceFake) States(context.Context, []uuid.UUID) (map[uuid.UUID]entity.PresenceState, error) {
	return f.states, f.statesErr
}
func (f *presenceFake) Claim(context.Context, uuid.UUID) (bool, error) { return f.claim, f.claimErr }
func (f *presenceFake) Release(context.Context, uuid.UUID)             { f.released++ }
func (f *presenceFake) PresencePeers(context.Context, uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	return map[uuid.UUID]uuid.UUID{f.conversation: f.peer}, f.errorPeers
}
func (f *presenceFake) PresenceSeen(context.Context, uuid.UUID, time.Time) error {
	f.published++
	return f.errorPublish
}
func (f *presenceFake) ChatChanged(_ context.Context, id, conversation uuid.UUID) {
	if id != f.peer || conversation != f.conversation {
		panic("presence leaked to wrong user")
	}
	f.pushed++
}

func TestPresenceChange_TransitionsThrottleAndFailures(t *testing.T) {
	failure := errors.New("unavailable")
	for _, tc := range []struct {
		name                        string
		fake                        presenceFake
		leave                       bool
		published, pushed, released int
	}{
		{name: "first connection", fake: presenceFake{changed: true, claim: true}, published: 1, pushed: 1},
		{name: "second connection or heartbeat", fake: presenceFake{}},
		{name: "periodic checkpoint", fake: presenceFake{claim: true}, published: 1},
		{name: "last disconnect", fake: presenceFake{changed: true}, leave: true, published: 1, pushed: 1},
		{name: "redis failure", fake: presenceFake{changeErr: failure}},
		{name: "claim failure", fake: presenceFake{claimErr: failure}},
		{name: "publish failure releases claim", fake: presenceFake{claim: true, errorPublish: failure}, published: 1, released: 1},
		{name: "disconnect publish failure", fake: presenceFake{errorPublish: failure}, leave: true, published: 1},
		{name: "peers failure", fake: presenceFake{changed: true, errorPeers: failure}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := tc.fake
			f.peer = uuid.New()
			f.conversation = uuid.New()
			NewPresenceUsecase(&f, &f, &f).Change(uuid.New(), "socket", tc.leave)
			if f.published != tc.published || f.pushed != tc.pushed || f.released != tc.released {
				t.Fatalf("publish=%d push=%d release=%d", f.published, f.pushed, f.released)
			}
		})
	}
}

type presenceChatStore struct {
	ChatStore
	peer uuid.UUID
	seen *time.Time
}

func (f presenceChatStore) Chats(context.Context, uuid.UUID, bool) ([]entity.Conversation, error) {
	return []entity.Conversation{{Peer: entity.ChatUser{ID: f.peer, LastSeenAt: f.seen}}}, nil
}
func TestChatList_PresenceAndRedisFailure_PreservesMessages(t *testing.T) {
	id := uuid.New()
	at := time.Now().UTC()
	old := at.Add(-time.Hour)
	for _, tc := range []struct {
		name    string
		online  bool
		seen    time.Time
		failure bool
	}{
		{"online", true, at, false}, {"offline", false, at, false}, {"database fallback", false, time.Time{}, false}, {"redis outage", false, time.Time{}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := &presenceFake{states: map[uuid.UUID]entity.PresenceState{id: {Online: tc.online, Seen: tc.seen}}}
			if tc.failure {
				f.statesErr = errors.New("redis unavailable")
			}
			got, err := NewChatUsecase(presenceChatStore{peer: id, seen: &old}, nil).WithPresence(f).List(context.Background(), uuid.New(), false)
			if err != nil || len(got) != 1 {
				t.Fatal("presence outage broke chat")
			}
			peer := got[0].Peer
			if tc.failure {
				if peer.Online != nil {
					t.Fatal("unknown status reported as offline")
				}
			} else if peer.Online == nil || *peer.Online != tc.online {
				t.Fatal("wrong online state")
			}
			want := old
			if !tc.seen.IsZero() {
				want = tc.seen
			}
			if !peer.LastSeenAt.Equal(want) {
				t.Fatal("last seen fallback failed")
			}
		})
	}
}
