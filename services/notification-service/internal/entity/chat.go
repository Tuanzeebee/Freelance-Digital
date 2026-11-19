package entity

import (
	"github.com/google/uuid"
	"time"
)

type PresenceState struct {
	Online bool
	Seen   time.Time
}

type ChatUser struct {
	Username   string     `json:"username"`
	ID         uuid.UUID  `json:"id"`
	Name       string     `json:"name"`
	Online     *bool      `json:"online"`
	LastSeenAt *time.Time `json:"last_seen_at"`
	// AvatarURL is the public profile mirror; only http(s) URLs are returned.
	AvatarURL string `json:"avatar_url,omitempty"`
}

// Chat context kinds (ADR-034): what a message is about.
const (
	ChatContextAsset    = "asset"
	ChatContextOrder    = "order"
	ChatContextJob      = "job"
	ChatContextContract = "contract"
)

// ChatContextRef points at one shared asset, order, job or contract.
type ChatContextRef struct {
	Kind string    `json:"kind"`
	ID   uuid.UUID `json:"id"`
}

// ChatContext is a ChatContextRef as the viewer may see it. Role is the viewer's own role.
// Redacted means Title is the public NDA summary, not the confidential job title.
type ChatContext struct {
	Kind       string     `json:"kind"`
	ID         uuid.UUID  `json:"id"`
	Title      string     `json:"title"`
	Redacted   bool       `json:"redacted"`
	Role       string     `json:"role"`
	Status     string     `json:"status"`
	Amount     *string    `json:"amount"`
	Currency   string     `json:"currency"`
	AssetID    *uuid.UUID `json:"asset_id,omitempty"`
	JobID      *uuid.UUID `json:"job_id,omitempty"`
	LastUsedAt *time.Time `json:"last_used_at"`
}

type Conversation struct {
	ID          uuid.UUID       `json:"id"`
	Peer        ChatUser        `json:"peer"`
	LastMessage string          `json:"last_message"`
	LastContext *ChatContextRef `json:"last_context"`
	Unread      int             `json:"unread"`
	PeerRead    int64           `json:"peer_read"`
	Archived    bool            `json:"archived"`
	UpdatedAt   time.Time       `json:"updated_at"`
	// BlockedByMe: the caller blocked the peer. CanMessage is false when either side blocked,
	// so the blocked person learns only that messages cannot be sent (ADR-055).
	BlockedByMe bool `json:"blocked_by_me"`
	CanMessage  bool `json:"can_message"`
}

// ChatBlock is one person the caller has blocked.
type ChatBlock struct {
	User      ChatUser  `json:"user"`
	BlockedAt time.Time `json:"blocked_at"`
}

// What a safety report points at.
const (
	ReportUser    = "user"
	ReportMessage = "message"
	ReportJob     = "job"
)

// SafetyReport is a report for moderators (admin_read.safety_reports).
type SafetyReport struct {
	ID              uuid.UUID
	ReporterID      uuid.UUID
	TargetKind      string
	TargetID        string
	TargetAccountID *uuid.UUID
	ConversationID  *uuid.UUID
	MessageSnapshot *string
	Reason          string
	Note            string
}

type ChatMessage struct {
	Notification   *Notification   `json:"-"`
	ID             uuid.UUID       `json:"id"`
	ConversationID uuid.UUID       `json:"conversation_id"`
	SenderID       uuid.UUID       `json:"sender_id"`
	ClientID       uuid.UUID       `json:"client_id"`
	Sequence       int64           `json:"sequence"`
	Body           string          `json:"body"`
	Context        *ChatContextRef `json:"context"`
	Attachment     *ChatAttachment `json:"attachment"`
	Call           *ChatCall       `json:"call"`
	CreatedAt      time.Time       `json:"created_at"`
}

// ChatAttachment is a file sent in a conversation (ADR-034). Only ready ones are ever served, and
// only to the two participants. MIME is sniffed from the content, never taken from the client.
type ChatAttachment struct {
	ID             uuid.UUID `json:"id"`
	ConversationID uuid.UUID `json:"conversation_id"`
	UploaderID     uuid.UUID `json:"uploader_id"`
	FileName       string    `json:"file_name"`
	SizeBytes      int64     `json:"size_bytes"`
	MIME           string    `json:"mime"`
	Status         string    `json:"status"`
	RejectReason   string    `json:"reject_reason,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
	SHA256         []byte    `json:"-"`
	StorageKey     string    `json:"-"`
}

// ChatSend is one message to store.
type ChatSend struct {
	Sender, ConversationID, ClientID uuid.UUID
	Body                             string
	Context                          *ChatContextRef
	// ContextTitle is the recipient's view of Context, copied into their bell notification.
	ContextTitle string
	AttachmentID *uuid.UUID
}

// ChatCall is a 1:1 voice/video call (ADR-034). Media is peer-to-peer; this is the record.
type ChatCall struct {
	ID              uuid.UUID  `json:"id"`
	ConversationID  uuid.UUID  `json:"conversation_id"`
	CallerID        uuid.UUID  `json:"caller_id"`
	CalleeID        uuid.UUID  `json:"callee_id"`
	Media           string     `json:"media"`
	Status          string     `json:"status"`
	CreatedAt       time.Time  `json:"created_at"`
	AnsweredAt      *time.Time `json:"answered_at,omitempty"`
	EndedAt         *time.Time `json:"ended_at,omitempty"`
	DurationSeconds int64      `json:"duration_seconds"`
}

// ICEServer is one STUN/TURN entry for RTCPeerConnection.
type ICEServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
}
