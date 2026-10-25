package usecase

import (
	"context"
	"fmt"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"strings"
	"time"
	"unicode/utf8"
)

type ChatStore interface {
	ChatUsers(context.Context, uuid.UUID, string) ([]entity.ChatUser, error)
	OpenChat(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error)
	Chats(context.Context, uuid.UUID) ([]entity.Conversation, error)
	ChatConversation(context.Context, uuid.UUID, uuid.UUID) (*entity.Conversation, error)
	ChatPeer(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error)
	ChatHistory(context.Context, uuid.UUID, uuid.UUID, int64) ([]entity.ChatMessage, error)
	SendChat(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, string) (*entity.ChatMessage, error)
	ReadChat(context.Context, uuid.UUID, uuid.UUID, int64) error
}
type ChatPusher interface {
	ChatChanged(context.Context, uuid.UUID, uuid.UUID)
}
type ChatNotifier interface {
	Push(context.Context, entity.Notification)
	NotificationsChanged(context.Context, uuid.UUID)
}
type ChatUsecase struct {
	store    ChatStore
	push     ChatPusher
	presence PresenceCache
	notifier ChatNotifier
}

func NewChatUsecase(s ChatStore, p ChatPusher) *ChatUsecase          { return &ChatUsecase{store: s, push: p} }
func (u *ChatUsecase) WithPresence(p PresenceCache) *ChatUsecase     { u.presence = p; return u }
func (u *ChatUsecase) WithNotifications(n ChatNotifier) *ChatUsecase { u.notifier = n; return u }
func (u *ChatUsecase) Users(ctx context.Context, self uuid.UUID, q string) ([]entity.ChatUser, error) {
	q = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(q), "@"))
	if utf8.RuneCountInString(q) < 2 || utf8.RuneCountInString(q) > 100 {
		return nil, fmt.Errorf("usecase.ChatUsers: %w", ErrValidation)
	}
	out, err := u.store.ChatUsers(ctx, self, q)
	return out, chatError("Users", err)
}
func chatError(op string, err error) error {
	if err != nil {
		return fmt.Errorf("usecase.Chat%s: %w", op, err)
	}
	return nil
}
func (u *ChatUsecase) Open(ctx context.Context, self, peer uuid.UUID) (uuid.UUID, error) {
	if self == peer || peer == uuid.Nil {
		return uuid.Nil, fmt.Errorf("usecase.ChatOpen: %w", ErrValidation)
	}
	id, err := u.store.OpenChat(ctx, self, peer)
	return id, chatError("Open", err)
}
func (u *ChatUsecase) List(ctx context.Context, self uuid.UUID) ([]entity.Conversation, error) {
	out, err := u.store.Chats(ctx, self)
	u.attachPresence(ctx, out)
	return out, chatError("List", err)
}
func (u *ChatUsecase) Conversation(ctx context.Context, self, id uuid.UUID) (*entity.Conversation, error) {
	c, err := u.store.ChatConversation(ctx, self, id)
	if err != nil {
		return nil, chatError("Conversation", err)
	}
	out := []entity.Conversation{*c}
	u.attachPresence(ctx, out)
	return &out[0], nil
}
func (u *ChatUsecase) attachPresence(ctx context.Context, out []entity.Conversation) {
	if u.presence != nil && len(out) > 0 {
		ids := make([]uuid.UUID, len(out))
		for i := range out {
			ids[i] = out[i].Peer.ID
		}
		presenceCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		states, e := u.presence.States(presenceCtx, ids)
		cancel()
		if e == nil {
			for i := range out {
				s := states[out[i].Peer.ID]
				online := s.Online
				out[i].Peer.Online = &online
				if !s.Seen.IsZero() && (out[i].Peer.LastSeenAt == nil || s.Seen.After(*out[i].Peer.LastSeenAt)) {
					at := s.Seen
					out[i].Peer.LastSeenAt = &at
				}
			}
		}
	}
}
func (u *ChatUsecase) History(ctx context.Context, self, id uuid.UUID, before int64) ([]entity.ChatMessage, error) {
	if before < 0 {
		return nil, fmt.Errorf("usecase.ChatHistory: %w", ErrValidation)
	}
	out, err := u.store.ChatHistory(ctx, self, id, before)
	return out, chatError("History", err)
}
func (u *ChatUsecase) Send(ctx context.Context, self, id, client uuid.UUID, body string) (*entity.ChatMessage, error) {
	body = strings.TrimSpace(body)
	if client == uuid.Nil || !utf8.ValidString(body) || utf8.RuneCountInString(body) < 1 || utf8.RuneCountInString(body) > 4000 || strings.ContainsRune(body, 0) {
		return nil, fmt.Errorf("usecase.ChatSend: %w", ErrValidation)
	}
	peer, err := u.store.ChatPeer(ctx, self, id)
	if err != nil {
		return nil, chatError("Send", err)
	}
	m, err := u.store.SendChat(ctx, self, id, client, body)
	if err != nil {
		return nil, chatError("Send", err)
	}
	if u.push != nil {
		u.push.ChatChanged(ctx, self, id)
		u.push.ChatChanged(ctx, peer, id)
	}
	if u.notifier != nil && m.Notification != nil {
		u.notifier.Push(ctx, *m.Notification)
	}
	return m, nil
}
func (u *ChatUsecase) Read(ctx context.Context, self, id uuid.UUID, sequence int64) error {
	if sequence < 1 {
		return fmt.Errorf("usecase.ChatRead: %w", ErrValidation)
	}
	peer, err := u.store.ChatPeer(ctx, self, id)
	if err != nil {
		return chatError("Read", err)
	}
	if err := u.store.ReadChat(ctx, self, id, sequence); err != nil {
		return chatError("Read", err)
	}
	if u.notifier != nil {
		u.notifier.NotificationsChanged(ctx, self)
	}
	if u.push != nil {
		u.push.ChatChanged(ctx, self, id)
		u.push.ChatChanged(ctx, peer, id)
	}
	return nil
}
