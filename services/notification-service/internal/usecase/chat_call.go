package usecase

import (
	"context"
	"crypto/hmac"
	"crypto/sha1" // #nosec G505 -- TURN REST credentials (coturn use-auth-secret) are defined as HMAC-SHA1
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
)

// Live call signalling events (never stored). The browser exchanges WebRTC offers/answers through
// them; media then flows peer-to-peer or through TURN, never through this service.
const (
	ChatEventCallInvite = "chat.call.invite"
	ChatEventCallAnswer = "chat.call.answer"
	ChatEventCallEnd    = "chat.call.end"
)

const maxSDPBytes = 16 << 10

// ErrCallsOff: no live transport for signalling, so a call could never connect (503).
var ErrCallsOff = errors.New("calls unavailable")

// CallConfig: ICE servers handed to browsers. TURN credentials are short-lived HMAC tokens
// (coturn use-auth-secret), so the shared secret never leaves the server.
type CallConfig struct {
	STUNURLs, TURNURLs []string
	TURNSecret         string
	CredentialTTL      time.Duration
	// RingFor is how long a call may ring before it can no longer be answered.
	RingFor time.Duration
}

func init() {
	for _, e := range []string{ChatEventCallInvite, ChatEventCallAnswer, ChatEventCallEnd} {
		chatEvents[e] = true
	}
}

// WithCalls enables voice/video calls.
func (u *ChatUsecase) WithCalls(cfg CallConfig) *ChatUsecase {
	if cfg.RingFor <= 0 {
		cfg.RingFor = 45 * time.Second
	}
	if cfg.CredentialTTL <= 0 {
		cfg.CredentialTTL = time.Hour
	}
	u.calls = &cfg
	return u
}

// ICEServers returns the STUN/TURN servers for the caller's RTCPeerConnection. Each TURN username
// carries its expiry and account; the credential is HMAC-SHA1(secret, username), base64.
func (u *ChatUsecase) ICEServers(self uuid.UUID, now time.Time) ([]entity.ICEServer, time.Duration, error) {
	if u.calls == nil {
		return nil, 0, fmt.Errorf("usecase.ICEServers: %w", ErrCallsOff)
	}
	out := []entity.ICEServer{}
	if len(u.calls.STUNURLs) > 0 {
		out = append(out, entity.ICEServer{URLs: u.calls.STUNURLs})
	}
	if len(u.calls.TURNURLs) > 0 && u.calls.TURNSecret != "" {
		user := fmt.Sprintf("%d:%s", now.Add(u.calls.CredentialTTL).Unix(), self)
		mac := hmac.New(sha1.New, []byte(u.calls.TURNSecret))
		mac.Write([]byte(user))
		out = append(out, entity.ICEServer{URLs: u.calls.TURNURLs, Username: user, Credential: base64.StdEncoding.EncodeToString(mac.Sum(nil))})
	}
	return out, u.calls.CredentialTTL, nil
}

func validSDP(sdp string) bool {
	return len(sdp) > 0 && len(sdp) <= maxSDPBytes && utf8.ValidString(sdp) && strings.HasPrefix(sdp, "v=0") && !strings.ContainsRune(sdp, 0)
}

func (u *ChatUsecase) callsReady() error {
	if u.calls == nil || u.signals == nil {
		return ErrCallsOff
	}
	return nil
}

func mustJSON(v any) json.RawMessage {
	b, _ := json.Marshal(v) // plain structs of strings: cannot fail
	return b
}

// StartCall rings the peer with the caller's WebRTC offer.
func (u *ChatUsecase) StartCall(ctx context.Context, self, id uuid.UUID, media, sdp string) (*entity.ChatCall, error) {
	if err := u.callsReady(); err != nil {
		return nil, fmt.Errorf("usecase.StartCall: %w", err)
	}
	if (media != "audio" && media != "video") || !validSDP(sdp) {
		return nil, fmt.Errorf("usecase.StartCall: %w", ErrValidation)
	}
	if err := u.ensurePeerReachable(ctx, self, id); err != nil {
		return nil, chatError("StartCall", err)
	}
	call, err := u.store.StartChatCall(ctx, self, id, uuid.New(), media)
	if err != nil {
		return nil, chatError("StartCall", err)
	}
	// The callee's view of the conversation names the caller (and respects ban/deletion).
	theirs, err := u.store.ChatConversation(ctx, call.CalleeID, id)
	if err != nil {
		return nil, chatError("StartCall", err)
	}
	u.signals.ChatEvent(ctx, call.CalleeID, id, self, ChatEventCallInvite, mustJSON(map[string]any{
		"call_id": call.ID, "media": media, "sdp": sdp,
		"caller": map[string]string{"id": self.String(), "name": theirs.Peer.Name, "avatar_url": theirs.Peer.AvatarURL},
	}))
	return call, nil
}

// AnswerCall accepts a ringing call with the callee's WebRTC answer.
func (u *ChatUsecase) AnswerCall(ctx context.Context, self, id, callID uuid.UUID, sdp string) (*entity.ChatCall, error) {
	if err := u.callsReady(); err != nil {
		return nil, fmt.Errorf("usecase.AnswerCall: %w", err)
	}
	if !validSDP(sdp) {
		return nil, fmt.Errorf("usecase.AnswerCall: %w", ErrValidation)
	}
	if err := u.ensurePeerReachable(ctx, self, id); err != nil {
		return nil, chatError("AnswerCall", err)
	}
	call, err := u.store.AnswerChatCall(ctx, self, id, callID, int(u.calls.RingFor.Seconds()))
	if err != nil {
		return nil, chatError("AnswerCall", err)
	}
	u.signals.ChatEvent(ctx, call.CallerID, id, self, ChatEventCallAnswer, mustJSON(map[string]any{"call_id": call.ID, "sdp": sdp}))
	return call, nil
}

// EndCall hangs up, cancels or declines (the store decides which) and tells the other side.
func (u *ChatUsecase) EndCall(ctx context.Context, self, id, callID uuid.UUID) (*entity.ChatCall, error) {
	if err := u.callsReady(); err != nil {
		return nil, fmt.Errorf("usecase.EndCall: %w", err)
	}
	m, call, err := u.store.FinishChatCall(ctx, self, id, callID)
	if err != nil {
		return nil, chatError("EndCall", err)
	}
	if m == nil {
		return call, nil // already over: nothing new to tell anyone
	}
	other := call.CallerID
	if self == call.CallerID {
		other = call.CalleeID
	}
	u.signals.ChatEvent(ctx, other, id, self, ChatEventCallEnd, mustJSON(map[string]any{"call_id": call.ID, "status": call.Status}))
	if u.push != nil {
		u.push.ChatChanged(ctx, call.CallerID, id)
		u.push.ChatChanged(ctx, call.CalleeID, id)
	}
	if u.notifier != nil && m.Notification != nil {
		u.notifier.Push(ctx, *m.Notification)
	}
	return call, nil
}
