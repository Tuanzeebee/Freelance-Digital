package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	profanity "github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"strings"
	"time"
	"unicode/utf8"
)

type ChatStore interface {
	ChatUsers(context.Context, uuid.UUID, string) ([]entity.ChatUser, error)
	OpenChat(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error)
	Chats(context.Context, uuid.UUID, bool) ([]entity.Conversation, error)
	ChatConversation(context.Context, uuid.UUID, uuid.UUID) (*entity.Conversation, error)
	ChatPeer(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error)
	ChatHistory(context.Context, uuid.UUID, uuid.UUID, int64, *entity.ChatContextRef) ([]entity.ChatMessage, error)
	SendChat(context.Context, entity.ChatSend) (*entity.ChatMessage, error)
	CreateChatAttachment(context.Context, entity.ChatAttachment) (*entity.ChatAttachment, error)
	ChatAttachment(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (*entity.ChatAttachment, error)
	FinishChatAttachment(context.Context, uuid.UUID, string, string, string) (*entity.ChatAttachment, error)
	StartChatCall(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, string) (*entity.ChatCall, error)
	AnswerChatCall(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, int) (*entity.ChatCall, error)
	FinishChatCall(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (*entity.ChatMessage, *entity.ChatCall, error)
	ReadChat(context.Context, uuid.UUID, uuid.UUID, int64) error
	ChatContexts(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, *entity.ChatContextRef) ([]entity.ChatContext, error)
	ArchiveChat(context.Context, uuid.UUID, uuid.UUID, bool) error
	ChatCounterpart(context.Context, uuid.UUID, entity.ChatContextRef) (uuid.UUID, error)
	ChatJobOpenToAsk(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (bool, error)
	ChatBlocked(context.Context, uuid.UUID, uuid.UUID) (bool, error)
	ChatAccountExists(context.Context, uuid.UUID) (bool, error)
	BlockChatUser(context.Context, uuid.UUID, uuid.UUID) error
	UnblockChatUser(context.Context, uuid.UUID, uuid.UUID) error
	ChatBlocks(context.Context, uuid.UUID) ([]entity.ChatBlock, error)
	ChatMessageForReport(context.Context, uuid.UUID, uuid.UUID) (*entity.ChatMessage, error)
	SafetyReportID(context.Context, uuid.UUID, string, string) (uuid.UUID, bool, error)
	SafetyReportsToday(context.Context, uuid.UUID) (int, error)
	InsertSafetyReport(context.Context, entity.SafetyReport) (uuid.UUID, bool, error)
}
type ChatPusher interface {
	ChatChanged(context.Context, uuid.UUID, uuid.UUID)
}

// ChatSignaler carries ephemeral, never-stored chat events (typing, call signalling) to one
// recipient's sockets on every pod.
type ChatSignaler interface {
	ChatEvent(ctx context.Context, recipient, conversation, from uuid.UUID, event string, data json.RawMessage)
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
	signals  ChatSignaler
	blob     AttachmentBlob
	scanner  AttachmentScanner
	files    AttachmentConfig
	calls    *CallConfig
}

// ChatEventTyping is the only typing event; the client shows it for a few seconds.
const ChatEventTyping = "chat.typing"

func NewChatUsecase(s ChatStore, p ChatPusher) *ChatUsecase          { return &ChatUsecase{store: s, push: p} }
func (u *ChatUsecase) WithPresence(p PresenceCache) *ChatUsecase     { u.presence = p; return u }
func (u *ChatUsecase) WithNotifications(n ChatNotifier) *ChatUsecase { u.notifier = n; return u }
func (u *ChatUsecase) WithSignals(s ChatSignaler) *ChatUsecase       { u.signals = s; return u }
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
	if err := u.ensureNotBlocked(ctx, self, peer); err != nil {
		return uuid.Nil, chatError("Open", err)
	}
	id, err := u.store.OpenChat(ctx, self, peer)
	return id, chatError("Open", err)
}

// OpenAbout opens (or reuses) the conversation about ref. Without a peer the other party is
// derived from ref (asset seller, order/contract counterpart, job client), so a freelancer never
// needs the client's account id that ADR-012 hides. The context must be visible to the caller
// before any conversation exists: otherwise opening would itself reveal an anonymous client.
func (u *ChatUsecase) OpenAbout(ctx context.Context, self, peer uuid.UUID, ref entity.ChatContextRef) (uuid.UUID, *entity.ChatContext, error) {
	if !validRef(&ref) {
		return uuid.Nil, nil, fmt.Errorf("usecase.ChatOpenAbout: %w", ErrValidation)
	}
	if peer == uuid.Nil {
		p, err := u.store.ChatCounterpart(ctx, self, ref)
		if err != nil {
			return uuid.Nil, nil, chatError("OpenAbout", err)
		}
		peer = p
	}
	if self == peer {
		return uuid.Nil, nil, fmt.Errorf("usecase.ChatOpenAbout: %w", ErrValidation)
	}
	if err := u.ensureNotBlocked(ctx, self, peer); err != nil {
		return uuid.Nil, nil, chatError("OpenAbout", err)
	}
	// uuid.Nil conversation: nothing has been said yet, so only the base visibility rules apply.
	shared, err := u.store.ChatContexts(ctx, self, peer, uuid.Nil, &ref)
	if err != nil {
		return uuid.Nil, nil, chatError("OpenAbout", err)
	}
	if len(shared) == 0 {
		// A freelancer may ask the client of a public, open job before applying. The job is not a
		// shared context yet (no proposal or invitation), so the chat opens without one.
		if ref.Kind != entity.ChatContextJob {
			return uuid.Nil, nil, fmt.Errorf("usecase.ChatOpenAbout: context not shared: %w", ErrNotFound)
		}
		ok, err := u.store.ChatJobOpenToAsk(ctx, self, peer, ref.ID)
		if err != nil {
			return uuid.Nil, nil, chatError("OpenAbout", err)
		}
		if !ok {
			return uuid.Nil, nil, fmt.Errorf("usecase.ChatOpenAbout: context not shared: %w", ErrNotFound)
		}
		id, err := u.store.OpenChat(ctx, self, peer)
		return id, nil, chatError("OpenAbout", err)
	}
	id, err := u.store.OpenChat(ctx, self, peer)
	if err != nil {
		return uuid.Nil, nil, chatError("OpenAbout", err)
	}
	return id, &shared[0], nil
}

// List returns the inbox, or the archive when archived is true.
func (u *ChatUsecase) List(ctx context.Context, self uuid.UUID, archived bool) ([]entity.Conversation, error) {
	out, err := u.store.Chats(ctx, self, archived)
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

// ValidContextKind reports whether kind names a chat context.
func ValidContextKind(kind string) bool {
	switch kind {
	case entity.ChatContextAsset, entity.ChatContextOrder, entity.ChatContextJob, entity.ChatContextContract:
		return true
	}
	return false
}
func validRef(r *entity.ChatContextRef) bool {
	return r == nil || (ValidContextKind(r.Kind) && r.ID != uuid.Nil)
}

// Contexts lists what the caller and the peer share (assets, orders, jobs, contracts), as the
// caller may see it. Only participants get an answer; others get not-found.
func (u *ChatUsecase) Contexts(ctx context.Context, self, id uuid.UUID) ([]entity.ChatContext, error) {
	peer, err := u.store.ChatPeer(ctx, self, id)
	if err != nil {
		return nil, chatError("Contexts", err)
	}
	out, err := u.store.ChatContexts(ctx, self, peer, id, nil)
	return out, chatError("Contexts", err)
}
func (u *ChatUsecase) History(ctx context.Context, self, id uuid.UUID, before int64, filter *entity.ChatContextRef) ([]entity.ChatMessage, error) {
	if before < 0 || !validRef(filter) {
		return nil, fmt.Errorf("usecase.ChatHistory: %w", ErrValidation)
	}
	out, err := u.store.ChatHistory(ctx, self, id, before, filter)
	return out, chatError("History", err)
}

// Send stores a message, optionally about one context. A context the sender does not share with
// the peer is a validation error, the same answer as an unknown one, so it reveals nothing.
func (u *ChatUsecase) Send(ctx context.Context, self, id, client uuid.UUID, body string, ref *entity.ChatContextRef, attachment *uuid.UUID) (*entity.ChatMessage, error) {
	body = profanity.Mask(strings.TrimSpace(body)) // offensive words are stored masked (ADR-067)
	// A file may go without a caption; text alone must say something.
	minRunes := 1
	if attachment != nil {
		minRunes = 0
	}
	if client == uuid.Nil || !utf8.ValidString(body) || utf8.RuneCountInString(body) < minRunes || utf8.RuneCountInString(body) > 4000 || strings.ContainsRune(body, 0) || !validRef(ref) || (attachment != nil && *attachment == uuid.Nil) {
		return nil, fmt.Errorf("usecase.ChatSend: %w", ErrValidation)
	}
	peer, err := u.store.ChatPeer(ctx, self, id)
	if err != nil {
		return nil, chatError("Send", err)
	}
	if err := u.ensureNotBlocked(ctx, self, peer); err != nil {
		return nil, chatError("Send", err)
	}
	title := ""
	if ref != nil {
		mine, err := u.store.ChatContexts(ctx, self, peer, id, ref)
		if err != nil {
			return nil, chatError("Send", err)
		}
		if len(mine) == 0 {
			return nil, fmt.Errorf("usecase.ChatSend: context not shared: %w", ErrValidation)
		}
		// The bell shows the recipient's own view (an NDA job stays redacted for them).
		theirs, err := u.store.ChatContexts(ctx, peer, self, id, ref)
		if err != nil {
			return nil, chatError("Send", err)
		}
		if len(theirs) == 1 {
			title = theirs[0].Title
		}
	}
	m, err := u.store.SendChat(ctx, entity.ChatSend{Sender: self, ConversationID: id, ClientID: client, Body: body, Context: ref, ContextTitle: title, AttachmentID: attachment})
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

// Archive moves the conversation into (or out of) the caller's archive only.
func (u *ChatUsecase) Archive(ctx context.Context, self, id uuid.UUID, archived bool) error {
	if err := u.store.ArchiveChat(ctx, self, id, archived); err != nil {
		return chatError("Archive", err)
	}
	if u.push != nil {
		u.push.ChatChanged(ctx, self, id)
	}
	return nil
}

// Typing tells the peer, live only, that the caller is typing. Nothing is stored.
func (u *ChatUsecase) Typing(ctx context.Context, self, id uuid.UUID) error {
	peer, err := u.store.ChatPeer(ctx, self, id)
	if err != nil {
		return chatError("Typing", err)
	}
	if err := u.ensureNotBlocked(ctx, self, peer); err != nil {
		return chatError("Typing", err)
	}
	if u.signals != nil {
		u.signals.ChatEvent(ctx, peer, id, self, ChatEventTyping, nil)
	}
	return nil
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

// chatEvents is every ephemeral event the fan-out may carry to a browser.
var chatEvents = map[string]bool{ChatEventTyping: true}

// ChatEventAllowed reports whether event may be fanned out to a browser.
func ChatEventAllowed(event string) bool { return chatEvents[event] }
