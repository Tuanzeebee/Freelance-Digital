package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/google/uuid"
)

type signalFake struct {
	recipient, conversation, from uuid.UUID
	event                         string
	n                             int
}

func (s *signalFake) ChatEvent(_ context.Context, recipient, conversation, from uuid.UUID, event string, _ json.RawMessage) {
	s.recipient, s.conversation, s.from, s.event = recipient, conversation, from, event
	s.n++
}

func TestChatSend_SharedContext_StoresRecipientTitle(t *testing.T) {
	self, peer, asset := uuid.New(), uuid.New(), uuid.New()
	f := &chatFake{peer: peer, shared: map[uuid.UUID][]entity.ChatContext{
		self: {{Kind: "job", ID: asset, Title: "Secret title"}},
		peer: {{Kind: "job", ID: asset, Title: "Public summary", Redacted: true}},
	}}
	ref := &entity.ChatContextRef{Kind: "job", ID: asset}
	m, err := NewChatUsecase(f, nil).Send(context.Background(), self, uuid.New(), uuid.New(), "hi", ref, nil)
	if err != nil || m.Context == nil || *m.Context != *ref {
		t.Fatalf("send: %+v %v", m, err)
	}
	if f.title != "Public summary" {
		t.Fatalf("bell must carry the recipient's (redacted) view, got %q", f.title)
	}
}

func TestChatSend_UnsharedOrMalformedContext_ValidationNoWrite(t *testing.T) {
	self := uuid.New()
	for _, ref := range []*entity.ChatContextRef{
		{Kind: "asset", ID: uuid.New()}, // not shared by the pair
		{Kind: "wallet", ID: uuid.New()},
		{Kind: "asset", ID: uuid.Nil},
	} {
		f := &chatFake{peer: uuid.New(), shared: map[uuid.UUID][]entity.ChatContext{}}
		_, err := NewChatUsecase(f, nil).Send(context.Background(), self, uuid.New(), uuid.New(), "hi", ref, nil)
		if !errors.Is(err, ErrValidation) || f.writes != 0 {
			t.Fatalf("%+v accepted: %v", ref, err)
		}
	}
}

func TestChatSend_ContextHiddenFromRecipient_SendsWithoutTitle(t *testing.T) {
	self, peer, job := uuid.New(), uuid.New(), uuid.New()
	f := &chatFake{peer: peer, shared: map[uuid.UUID][]entity.ChatContext{self: {{Kind: "job", ID: job, Title: "Anon"}}}}
	if _, err := NewChatUsecase(f, nil).Send(context.Background(), self, uuid.New(), uuid.New(), "hi", &entity.ChatContextRef{Kind: "job", ID: job}, nil); err != nil || f.title != "" {
		t.Fatalf("send: %v title %q", err, f.title)
	}
}

func TestChatContexts_NonMember_NotFound(t *testing.T) {
	_, err := NewChatUsecase(&chatFake{err: repository.ErrNotFound}, nil).Contexts(context.Background(), uuid.New(), uuid.New())
	if !errors.Is(err, repository.ErrNotFound) {
		t.Fatal(err)
	}
}

func TestChatContexts_Member_ReturnsViewerContexts(t *testing.T) {
	self := uuid.New()
	f := &chatFake{peer: uuid.New(), shared: map[uuid.UUID][]entity.ChatContext{self: {{Kind: "asset", ID: uuid.New()}}}}
	out, err := NewChatUsecase(f, nil).Contexts(context.Background(), self, uuid.New())
	if err != nil || len(out) != 1 {
		t.Fatalf("%+v %v", out, err)
	}
}

func TestChatHistory_BadFilter_Validation(t *testing.T) {
	_, err := NewChatUsecase(&chatFake{}, nil).History(context.Background(), uuid.New(), uuid.New(), 0, &entity.ChatContextRef{Kind: "x", ID: uuid.New()})
	if !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
}

func TestChatArchive_Success_NudgesOnlyCaller(t *testing.T) {
	self := uuid.New()
	f := &chatFake{}
	p := &chatPush{}
	if err := NewChatUsecase(f, p).Archive(context.Background(), self, uuid.New(), true); err != nil || f.archived == nil || !*f.archived || len(p.users) != 1 || p.users[0] != self {
		t.Fatalf("archive: %v %+v", err, p.users)
	}
}

func TestChatArchive_NonMember_NotFoundNoPush(t *testing.T) {
	p := &chatPush{}
	err := NewChatUsecase(&chatFake{err: repository.ErrNotFound}, p).Archive(context.Background(), uuid.New(), uuid.New(), true)
	if !errors.Is(err, repository.ErrNotFound) || len(p.users) != 0 {
		t.Fatal(err)
	}
}

func TestChatTyping_Member_SignalsPeerOnly(t *testing.T) {
	self, peer, conv := uuid.New(), uuid.New(), uuid.New()
	s := &signalFake{}
	if err := NewChatUsecase(&chatFake{peer: peer}, nil).WithSignals(s).Typing(context.Background(), self, conv); err != nil {
		t.Fatal(err)
	}
	if s.n != 1 || s.recipient != peer || s.from != self || s.conversation != conv || s.event != ChatEventTyping {
		t.Fatalf("signal: %+v", s)
	}
}

func TestChatTyping_NonMember_NoSignal(t *testing.T) {
	s := &signalFake{}
	err := NewChatUsecase(&chatFake{err: repository.ErrNotFound}, nil).WithSignals(s).Typing(context.Background(), uuid.New(), uuid.New())
	if !errors.Is(err, repository.ErrNotFound) || s.n != 0 {
		t.Fatal(err)
	}
}

func TestChatEventAllowed_UnknownEvent_Rejected(t *testing.T) {
	if !ChatEventAllowed(ChatEventTyping) || ChatEventAllowed("chat.anything") {
		t.Fatal("event allowlist")
	}
}

type openFake struct {
	*chatFake
	counterpart uuid.UUID
	opened      int
	askable     bool
}

func (f *openFake) ChatJobOpenToAsk(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (bool, error) {
	return f.askable, nil
}

func (f *openFake) ChatCounterpart(context.Context, uuid.UUID, entity.ChatContextRef) (uuid.UUID, error) {
	if f.counterpart == uuid.Nil {
		return uuid.Nil, repository.ErrNotFound
	}
	return f.counterpart, nil
}
func (f *openFake) OpenChat(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error) {
	f.opened++
	return uuid.New(), nil
}

func TestChatOpenAbout_NoPeer_DerivesCounterpart(t *testing.T) {
	self, seller, asset := uuid.New(), uuid.New(), uuid.New()
	f := &openFake{chatFake: &chatFake{shared: map[uuid.UUID][]entity.ChatContext{self: {{Kind: "asset", ID: asset, Title: "Logo"}}}}, counterpart: seller}
	id, c, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, uuid.Nil, entity.ChatContextRef{Kind: "asset", ID: asset})
	if err != nil || id == uuid.Nil || c == nil || c.Title != "Logo" || f.opened != 1 {
		t.Fatalf("open about: %v %+v", err, c)
	}
}

func TestChatOpenAbout_HiddenContext_NoConversationCreated(t *testing.T) {
	self, job := uuid.New(), uuid.New()
	f := &openFake{chatFake: &chatFake{shared: map[uuid.UUID][]entity.ChatContext{}}, counterpart: uuid.New()}
	_, _, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, uuid.Nil, entity.ChatContextRef{Kind: "job", ID: job})
	if !errors.Is(err, ErrNotFound) || f.opened != 0 {
		t.Fatalf("hidden job opened a conversation: %v", err)
	}
}

func TestChatOpenAbout_PublicOpenJobNotShared_OpensPlainChat(t *testing.T) {
	self, job := uuid.New(), uuid.New()
	f := &openFake{chatFake: &chatFake{shared: map[uuid.UUID][]entity.ChatContext{}}, counterpart: uuid.New(), askable: true}
	id, c, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, uuid.Nil, entity.ChatContextRef{Kind: "job", ID: job})
	if err != nil || id == uuid.Nil || c != nil || f.opened != 1 {
		t.Fatalf("public job: %v %+v", err, c)
	}
}

func TestChatOpenAbout_UnsharedNonJob_NotFoundEvenIfAskable(t *testing.T) {
	f := &openFake{chatFake: &chatFake{shared: map[uuid.UUID][]entity.ChatContext{}}, counterpart: uuid.New(), askable: true}
	_, _, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), uuid.New(), uuid.Nil, entity.ChatContextRef{Kind: "asset", ID: uuid.New()})
	if !errors.Is(err, ErrNotFound) || f.opened != 0 {
		t.Fatalf("unshared asset opened a conversation: %v", err)
	}
}

func TestChatOpenAbout_UnknownOrOwnContext_NotFoundOrValidation(t *testing.T) {
	self := uuid.New()
	f := &openFake{chatFake: &chatFake{}}
	if _, _, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, uuid.Nil, entity.ChatContextRef{Kind: "order", ID: uuid.New()}); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal(err)
	}
	if _, _, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, self, entity.ChatContextRef{Kind: "order", ID: uuid.New()}); !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
	if _, _, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, uuid.New(), entity.ChatContextRef{Kind: "nope", ID: uuid.New()}); !errors.Is(err, ErrValidation) || f.opened != 0 {
		t.Fatal(err)
	}
}
