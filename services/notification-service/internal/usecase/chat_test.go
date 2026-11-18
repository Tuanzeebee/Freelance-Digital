package usecase

import (
	"context"
	"errors"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/google/uuid"
	"strings"
	"testing"
)

type chatFake struct {
	ChatStore
	peer         uuid.UUID
	err          error
	body         string
	writes       int
	notification *entity.Notification
	// shared maps viewer -> the contexts that viewer may see (ChatContexts fake)
	shared   map[uuid.UUID][]entity.ChatContext
	ref      *entity.ChatContextRef
	title    string
	archived *bool
	attachment *uuid.UUID
}

func (f *chatFake) ChatPeer(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error) {
	return f.peer, f.err
}
func (f *chatFake) SendChat(_ context.Context, in entity.ChatSend) (*entity.ChatMessage, error) {
	self, id, client, body, ref, title := in.Sender, in.ConversationID, in.ClientID, in.Body, in.Context, in.ContextTitle
	f.attachment = in.AttachmentID
	f.writes++
	f.body, f.ref, f.title = body, ref, title
	return &entity.ChatMessage{SenderID: self, ConversationID: id, ClientID: client, Body: body, Context: ref, Notification: f.notification}, nil
}
func (f *chatFake) ChatContexts(_ context.Context, viewer, _, _ uuid.UUID, filter *entity.ChatContextRef) ([]entity.ChatContext, error) {
	out := []entity.ChatContext{}
	for _, c := range f.shared[viewer] {
		if filter == nil || (c.Kind == filter.Kind && c.ID == filter.ID) {
			out = append(out, c)
		}
	}
	return out, nil
}
func (f *chatFake) ArchiveChat(_ context.Context, _, _ uuid.UUID, archived bool) error {
	f.archived = &archived
	return f.err
}
func (f *chatFake) ReadChat(context.Context, uuid.UUID, uuid.UUID, int64) error { return f.err }
func (f *chatFake) ChatBlocked(context.Context, uuid.UUID, uuid.UUID) (bool, error) {
	return false, nil
}

type chatNotifierFake struct {
	pushed int
	read   []uuid.UUID
}

func (f *chatNotifierFake) Push(context.Context, entity.Notification) { f.pushed++ }
func (f *chatNotifierFake) NotificationsChanged(_ context.Context, id uuid.UUID) {
	f.read = append(f.read, id)
}
func TestChatSend_OnlyFreshNotification_IsPushed(t *testing.T) {
	for _, fresh := range []bool{true, false} {
		f := &chatFake{peer: uuid.New()}
		n := &chatNotifierFake{}
		if fresh {
			f.notification = &entity.Notification{ID: uuid.New()}
		}
		_, err := NewChatUsecase(f, nil).WithNotifications(n).Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), "message", nil, nil)
		want := 0
		if fresh {
			want = 1
		}
		if err != nil || n.pushed != want {
			t.Fatal("notification push did not match committed row")
		}
	}
}
func TestChatRead_Success_RefreshesOnlyReadersBell(t *testing.T) {
	self := uuid.New()
	n := &chatNotifierFake{}
	f := &chatFake{peer: uuid.New()}
	if err := NewChatUsecase(f, nil).WithNotifications(n).Read(context.Background(), self, uuid.New(), 1); err != nil || len(n.read) != 1 || n.read[0] != self {
		t.Fatal("reader bell not refreshed")
	}
}

type chatPush struct{ users []uuid.UUID }

func (p *chatPush) ChatChanged(_ context.Context, user, id uuid.UUID) {
	p.users = append(p.users, user)
}
func TestChatSend_InvalidInput_NoWrite(t *testing.T) {
	for _, body := range []string{" ", strings.Repeat("a", 4001), "bad\x00text"} {
		f := &chatFake{}
		u := NewChatUsecase(f, nil)
		_, err := u.Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), body, nil, nil)
		if !errors.Is(err, ErrValidation) || f.writes != 0 {
			t.Fatalf("invalid input accepted: %v", err)
		}
	}
}
func TestChatSend_NonMember_NoWriteOrPush(t *testing.T) {
	f := &chatFake{err: repository.ErrNotFound}
	p := &chatPush{}
	u := NewChatUsecase(f, p)
	_, err := u.Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), "hello", nil, nil)
	if !errors.Is(err, repository.ErrNotFound) || f.writes != 0 || len(p.users) != 0 {
		t.Fatal("non-member could send")
	}
}
func TestChatSend_Valid_StoresBeforeNotifyingBothParties(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := &chatFake{peer: peer}
	p := &chatPush{}
	u := NewChatUsecase(f, p)
	m, err := u.Send(context.Background(), self, uuid.New(), uuid.New(), " hello ", nil, nil)
	if err != nil || m.Body != "hello" || f.body != "hello" || len(p.users) != 2 || p.users[0] != self || p.users[1] != peer {
		t.Fatalf("unexpected send: %v", err)
	}
}
func TestChatOpen_Self_Validation(t *testing.T) {
	id := uuid.New()
	_, err := NewChatUsecase(&chatFake{}, nil).Open(context.Background(), id, id)
	if !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
}
