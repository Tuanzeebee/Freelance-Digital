package usecase

import (
	"context"
	"crypto/hmac"
	"crypto/sha1" // #nosec G505 -- checking the TURN REST credential format
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/google/uuid"
)

type callStore struct {
	*chatFake
	call     *entity.ChatCall
	finished *entity.ChatMessage
	answer   error
	ringFor  int
}

func (s *callStore) StartChatCall(_ context.Context, caller, id, callID uuid.UUID, media string) (*entity.ChatCall, error) {
	if s.err != nil {
		return nil, s.err
	}
	s.call = &entity.ChatCall{ID: callID, ConversationID: id, CallerID: caller, CalleeID: s.peer, Media: media, Status: "ringing"}
	return s.call, nil
}
func (s *callStore) ChatConversation(_ context.Context, viewer, id uuid.UUID) (*entity.Conversation, error) {
	return &entity.Conversation{ID: id, Peer: entity.ChatUser{ID: s.call.CallerID, Name: "Caller Name"}}, nil
}
func (s *callStore) AnswerChatCall(_ context.Context, self, _, _ uuid.UUID, ringFor int) (*entity.ChatCall, error) {
	s.ringFor = ringFor
	if s.answer != nil {
		return nil, s.answer
	}
	s.call.Status = "active"
	return s.call, nil
}
func (s *callStore) FinishChatCall(_ context.Context, self, _, _ uuid.UUID) (*entity.ChatMessage, *entity.ChatCall, error) {
	return s.finished, s.call, s.err
}

type eventLog struct{ events []struct{ to uuid.UUID; event string; data json.RawMessage } }

func (l *eventLog) ChatEvent(_ context.Context, to, _, _ uuid.UUID, event string, data json.RawMessage) {
	l.events = append(l.events, struct {
		to    uuid.UUID
		event string
		data  json.RawMessage
	}{to, event, data})
}

const offer = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n"

func callSetup() (*ChatUsecase, *callStore, *eventLog, *chatPush, *chatNotifierFake) {
	st := &callStore{chatFake: &chatFake{peer: uuid.New()}}
	ev, push, n := &eventLog{}, &chatPush{}, &chatNotifierFake{}
	u := NewChatUsecase(st, push).WithSignals(ev).WithNotifications(n).WithCalls(CallConfig{STUNURLs: []string{"stun:s"}, TURNURLs: []string{"turn:t"}, TURNSecret: "secret"})
	return u, st, ev, push, n
}

func TestChatCall_Start_RingsCalleeWithOfferAndCallerName(t *testing.T) {
	u, st, ev, _, _ := callSetup()
	self, conv := uuid.New(), uuid.New()
	call, err := u.StartCall(context.Background(), self, conv, "video", offer)
	if err != nil || call.Status != "ringing" || len(ev.events) != 1 || ev.events[0].to != st.peer || ev.events[0].event != ChatEventCallInvite {
		t.Fatalf("start: %+v %v %+v", call, err, ev.events)
	}
	var d struct {
		CallID uuid.UUID         `json:"call_id"`
		Media  string            `json:"media"`
		SDP    string            `json:"sdp"`
		Caller map[string]string `json:"caller"`
	}
	if err := json.Unmarshal(ev.events[0].data, &d); err != nil || d.CallID != call.ID || d.SDP != offer || d.Media != "video" || d.Caller["name"] != "Caller Name" {
		t.Fatalf("invite payload %s: %v", ev.events[0].data, err)
	}
}

func TestChatCall_StartBadInput_ValidationNoRing(t *testing.T) {
	u, st, ev, _, _ := callSetup()
	for _, c := range []struct{ media, sdp string }{
		{"screen", offer}, {"audio", ""}, {"audio", "not sdp"}, {"audio", "v=0" + strings.Repeat("a", 17<<10)}, {"audio", "v=0\x00"},
	} {
		if _, err := u.StartCall(context.Background(), uuid.New(), uuid.New(), c.media, c.sdp); !errors.Is(err, ErrValidation) || st.call != nil || len(ev.events) != 0 {
			t.Fatalf("%q accepted: %v", c.media, err)
		}
	}
}

func TestChatCall_NonMember_NotFound(t *testing.T) {
	u, st, ev, _, _ := callSetup()
	st.err = repository.ErrNotFound
	if _, err := u.StartCall(context.Background(), uuid.New(), uuid.New(), "audio", offer); !errors.Is(err, repository.ErrNotFound) || len(ev.events) != 0 {
		t.Fatal(err)
	}
}

func TestChatCall_Answer_SendsAnswerToCaller(t *testing.T) {
	u, st, ev, _, _ := callSetup()
	caller, conv := uuid.New(), uuid.New()
	call, _ := u.StartCall(context.Background(), caller, conv, "audio", offer)
	if _, err := u.AnswerCall(context.Background(), st.peer, conv, call.ID, offer); err != nil {
		t.Fatal(err)
	}
	if last := ev.events[len(ev.events)-1]; last.to != caller || last.event != ChatEventCallAnswer || st.ringFor != 45 {
		t.Fatalf("answer event %+v ringFor %d", last, st.ringFor)
	}
	st.answer = repository.ErrCallOver
	if _, err := u.AnswerCall(context.Background(), st.peer, conv, call.ID, offer); !errors.Is(err, repository.ErrCallOver) {
		t.Fatal(err)
	}
	if _, err := u.AnswerCall(context.Background(), st.peer, conv, call.ID, "bad"); !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
}

func TestChatCall_End_TellsOtherSideRefreshesBothAndPushesMissed(t *testing.T) {
	u, st, ev, push, n := callSetup()
	caller, conv := uuid.New(), uuid.New()
	call, _ := u.StartCall(context.Background(), caller, conv, "audio", offer)
	call.Status = "missed"
	st.finished = &entity.ChatMessage{ID: uuid.New(), Notification: &entity.Notification{ID: uuid.New()}}
	if _, err := u.EndCall(context.Background(), caller, conv, call.ID); err != nil {
		t.Fatal(err)
	}
	last := ev.events[len(ev.events)-1]
	if last.to != st.peer || last.event != ChatEventCallEnd || !strings.Contains(string(last.data), `"missed"`) || len(push.users) != 2 || n.pushed != 1 {
		t.Fatalf("end: %+v push %d bell %d", last, len(push.users), n.pushed)
	}
	// ending an already finished call tells nobody again
	st.finished = nil
	before := len(ev.events)
	if _, err := u.EndCall(context.Background(), st.peer, conv, call.ID); err != nil || len(ev.events) != before {
		t.Fatalf("idempotent end: %v", err)
	}
}

func TestChatCall_Disabled_Unavailable(t *testing.T) {
	u := NewChatUsecase(&chatFake{}, nil)
	if _, err := u.StartCall(context.Background(), uuid.New(), uuid.New(), "audio", offer); !errors.Is(err, ErrCallsOff) {
		t.Fatal(err)
	}
	if _, _, err := u.ICEServers(uuid.New(), time.Now()); !errors.Is(err, ErrCallsOff) {
		t.Fatal(err)
	}
	if _, err := u.EndCall(context.Background(), uuid.New(), uuid.New(), uuid.New()); !errors.Is(err, ErrCallsOff) {
		t.Fatal(err)
	}
	if _, err := u.AnswerCall(context.Background(), uuid.New(), uuid.New(), uuid.New(), offer); !errors.Is(err, ErrCallsOff) {
		t.Fatal(err)
	}
}

func TestChatCall_ICEServers_ShortLivedTURNCredential(t *testing.T) {
	u, _, _, _, _ := callSetup()
	self := uuid.New()
	now := time.Unix(1_800_000_000, 0)
	servers, ttl, err := u.ICEServers(self, now)
	if err != nil || len(servers) != 2 || ttl != time.Hour || servers[0].URLs[0] != "stun:s" || servers[0].Credential != "" {
		t.Fatalf("servers %+v %v", servers, err)
	}
	turn := servers[1]
	if turn.Username != "1800003600:"+self.String() {
		t.Fatalf("username %q", turn.Username)
	}
	mac := hmac.New(sha1.New, []byte("secret"))
	mac.Write([]byte(turn.Username))
	if turn.Credential != base64.StdEncoding.EncodeToString(mac.Sum(nil)) || strings.Contains(turn.Credential, "secret") {
		t.Fatal("credential is not HMAC(secret, username)")
	}
	// no secret: STUN only
	noTurn := NewChatUsecase(&chatFake{}, nil).WithCalls(CallConfig{STUNURLs: []string{"stun:s"}, TURNURLs: []string{"turn:t"}})
	if s, _, _ := noTurn.ICEServers(self, now); len(s) != 1 {
		t.Fatalf("turn without secret: %+v", s)
	}
}

func TestChatEventAllowed_CallEvents(t *testing.T) {
	for _, e := range []string{ChatEventCallInvite, ChatEventCallAnswer, ChatEventCallEnd} {
		if !ChatEventAllowed(e) {
			t.Fatal(e)
		}
	}
}
