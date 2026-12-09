package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"time"
)

var ErrChatConflict = errors.New("client_id already used for another message")

func (s *Store) ChatUsers(ctx context.Context, self uuid.UUID, query string) ([]entity.ChatUser, error) {
	rows, err := s.pool.Query(ctx, `WITH terms AS (
 SELECT to_tsquery('simple',COALESCE(string_agg(quote_literal(term)||':*',' & '),'')) AS query
 FROM unnest(tsvector_to_array(to_tsvector('simple',chat.normalized_search($2)))) AS term
 ) SELECT a.id,COALESCE(NULLIF(a.display_name,''),a.username,''),COALESCE(a.username,''),CASE WHEN a.avatar_url ~ '^https?://' THEN a.avatar_url ELSE '' END FROM accounts a CROSS JOIN terms
 WHERE a.id<>$1 AND a.deleted_at IS NULL AND a.is_active AND NOT a.is_banned AND
 NOT EXISTS(SELECT 1 FROM chat.blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=a.id) OR (b.blocker_id=a.id AND b.blocked_id=$1)) AND
 (lower(a.username) ^@ lower($2)
 OR to_tsvector('simple',chat.normalized_search(COALESCE(a.username,'')||' '||COALESCE(a.display_name,''))) @@ terms.query
 OR EXISTS(SELECT 1 FROM account_wallets w WHERE w.account_id=a.id AND lower(w.wallet_address) ^@ lower($2)))
 ORDER BY a.username NULLS LAST,a.id LIMIT 20`, self, query)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatUsers: %w", err)
	}
	defer rows.Close()
	out := []entity.ChatUser{}
	for rows.Next() {
		var u entity.ChatUser
		if err := rows.Scan(&u.ID, &u.Name, &u.Username, &u.AvatarURL); err != nil {
			return nil, fmt.Errorf("repository.ChatUsers: %w", err)
		}
		out = append(out, u)
	}
	return out, wrapChat("ChatUsers", rows.Err())
}
func wrapChat(op string, err error) error {
	if err != nil {
		return fmt.Errorf("repository.%s: %w", op, err)
	}
	return nil
}

func (s *Store) OpenChat(ctx context.Context, self, peer uuid.UUID) (uuid.UUID, error) {
	a, b := self, peer
	if a.String() > b.String() {
		a, b = b, a
	}
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `INSERT INTO chat.conversations(first_user,second_user) SELECT $1,$2 WHERE (SELECT count(*) FROM accounts WHERE id IN ($1,$2) AND deleted_at IS NULL AND is_active AND NOT is_banned)=2 ON CONFLICT(first_user,second_user) DO UPDATE SET first_user=EXCLUDED.first_user RETURNING id`, a, b).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return id, fmt.Errorf("repository.OpenChat: %w", ErrNotFound)
	}
	return id, wrapChat("OpenChat", err)
}

// Chats lists the caller's inbox (archived=false) or archive (archived=true).
func (s *Store) Chats(ctx context.Context, self uuid.UUID, archived bool) ([]entity.Conversation, error) {
	return s.chatConversations(ctx, self, nil, &archived)
}
func (s *Store) ChatConversation(ctx context.Context, self, id uuid.UUID) (*entity.Conversation, error) {
	out, err := s.chatConversations(ctx, self, &id, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatConversation: %w", err)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("repository.ChatConversation: %w", ErrNotFound)
	}
	return &out[0], nil
}
func (s *Store) chatConversations(ctx context.Context, self uuid.UUID, id *uuid.UUID, archived *bool) ([]entity.Conversation, error) {
	rows, err := s.pool.Query(ctx, `SELECT c.id,a.id,COALESCE(NULLIF(a.display_name,''),a.username,''),COALESCE(a.username,''),a.last_seen_at,CASE WHEN a.avatar_url ~ '^https?://' THEN a.avatar_url ELSE '' END,COALESCE(NULLIF(m.body,''),'📎 '||f.file_name,CASE WHEN m.call_id IS NOT NULL THEN '📞' END,''),m.context_kind,m.context_id,
 (SELECT count(*) FROM chat.messages n WHERE n.conversation_id=c.id AND n.sender_id<>$1 AND n.sequence>CASE WHEN c.first_user=$1 THEN c.first_read ELSE c.second_read END),
 CASE WHEN c.first_user=$1 THEN c.second_read ELSE c.first_read END,
 (CASE WHEN c.first_user=$1 THEN c.first_archived_at ELSE c.second_archived_at END) IS NOT NULL,c.updated_at,
 EXISTS(SELECT 1 FROM chat.blocks b WHERE b.blocker_id=$1 AND b.blocked_id=a.id),
 NOT EXISTS(SELECT 1 FROM chat.blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=a.id) OR (b.blocker_id=a.id AND b.blocked_id=$1))
 FROM chat.conversations c JOIN accounts a ON a.id=CASE WHEN c.first_user=$1 THEN c.second_user ELSE c.first_user END
 LEFT JOIN chat.messages m ON m.conversation_id=c.id AND m.sequence=c.last_sequence LEFT JOIN chat.attachments f ON f.id=m.attachment_id
 WHERE (c.first_user=$1 OR c.second_user=$1) AND a.deleted_at IS NULL AND a.is_active AND NOT a.is_banned AND ($2::uuid IS NULL OR c.id=$2)
 AND ($3::bool IS NULL OR $3=((CASE WHEN c.first_user=$1 THEN c.first_archived_at ELSE c.second_archived_at END) IS NOT NULL))
 ORDER BY c.updated_at DESC,c.id DESC LIMIT 100`, self, id, archived)
	if err != nil {
		return nil, fmt.Errorf("repository.Chats: %w", err)
	}
	defer rows.Close()
	out := []entity.Conversation{}
	for rows.Next() {
		var c entity.Conversation
		var kind *string
		var ref *uuid.UUID
		if err := rows.Scan(&c.ID, &c.Peer.ID, &c.Peer.Name, &c.Peer.Username, &c.Peer.LastSeenAt, &c.Peer.AvatarURL, &c.LastMessage, &kind, &ref, &c.Unread, &c.PeerRead, &c.Archived, &c.UpdatedAt, &c.BlockedByMe, &c.CanMessage); err != nil {
			return nil, fmt.Errorf("repository.Chats: %w", err)
		}
		c.LastContext = contextRef(kind, ref)
		out = append(out, c)
	}
	return out, wrapChat("Chats", rows.Err())
}

func contextRef(kind *string, id *uuid.UUID) *entity.ChatContextRef {
	if kind == nil || id == nil {
		return nil
	}
	return &entity.ChatContextRef{Kind: *kind, ID: *id}
}
func refParts(r *entity.ChatContextRef) (*string, *uuid.UUID) {
	if r == nil {
		return nil, nil
	}
	return &r.Kind, &r.ID
}
func sameRef(a, b *entity.ChatContextRef) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

// ArchiveChat moves the conversation to the caller's archive or back to the inbox.
// The peer's copy is untouched.
func (s *Store) ArchiveChat(ctx context.Context, self, id uuid.UUID, archived bool) error {
	tag, err := s.pool.Exec(ctx, `UPDATE chat.conversations SET
 first_archived_at=CASE WHEN first_user=$1 THEN (CASE WHEN $3::bool THEN COALESCE(first_archived_at,now()) END) ELSE first_archived_at END,
 second_archived_at=CASE WHEN second_user=$1 THEN (CASE WHEN $3::bool THEN COALESCE(second_archived_at,now()) END) ELSE second_archived_at END
 WHERE id=$2 AND (first_user=$1 OR second_user=$1)`, self, id, archived)
	if err != nil {
		return fmt.Errorf("repository.ArchiveChat: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("repository.ArchiveChat: %w", ErrNotFound)
	}
	return nil
}

func (s *Store) ChatPeer(ctx context.Context, self, id uuid.UUID) (uuid.UUID, error) {
	var peer uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT CASE WHEN first_user=$1 THEN second_user ELSE first_user END FROM chat.conversations WHERE id=$2 AND (first_user=$1 OR second_user=$1)`, self, id).Scan(&peer)
	if errors.Is(err, pgx.ErrNoRows) {
		return peer, fmt.Errorf("repository.ChatPeer: %w", ErrNotFound)
	}
	return peer, wrapChat("ChatPeer", err)
}

// chatContextsSQL lists what the pair ($1 viewer, $2 peer) can talk about in conversation $3, as
// the viewer may see it; $4/$5 optionally keep a single kind/id (used to validate a send).
// It reads other services' tables read-only (ADR-034). Visibility rules:
//   - contract: the pair are its client and freelancer.
//   - order: the pair are its buyer and seller; expired/cancelled ones only once referenced.
//   - job: one of the pair is the client and the other has a proposal or invitation on it. The
//     freelancer only sees anonymous/NDA jobs once the client revealed it (invitation, contract
//     or a message the client tagged with it): ADR-012 hides who the client is.
//   - asset: listed by either of the pair, sold between them, or already referenced.
//   - a confidential (NDA) job's title is replaced by its public summary for a freelancer who has
//     not accepted its NDA.
const chatContextsSQL = `WITH used AS (
 SELECT context_kind AS kind,context_id AS id,max(created_at) AS at,bool_or(sender_id=$2) AS peer_used
 FROM chat.messages WHERE conversation_id=$3 AND context_id IS NOT NULL GROUP BY 1,2
), pair_orders AS (
 SELECT o.id,o.order_code,o.buyer_id,o.asset_id,o.status,o.amount,o.currency FROM escrow.orders o
 WHERE (o.buyer_id=$1 AND o.seller_id=$2) OR (o.buyer_id=$2 AND o.seller_id=$1)
), ctx AS (
 SELECT 'contract'::text AS kind,c.id,j.title::text AS title,j.summary::text AS summary,
  (j.client_id<>$1 AND j.visibility='nda' AND NOT EXISTS(SELECT 1 FROM job.nda_acceptances n WHERE n.job_id=j.id AND n.account_id=$1)) AS redacted,
  CASE WHEN c.client_id=$1 THEN 'client' ELSE 'freelancer' END AS role,c.status::text AS status,
  (SELECT sum(m.amount_vnd) FROM job.contract_milestones m WHERE m.contract_id=c.id)::text AS amount,'VND'::text AS currency,
  NULL::uuid AS asset_id,c.job_id AS job_id,0 AS rank
 FROM job.contracts c JOIN job.jobs j ON j.id=c.job_id
 WHERE (c.client_id=$1 AND c.freelancer_id=$2) OR (c.client_id=$2 AND c.freelancer_id=$1)
 UNION ALL
 SELECT 'order',o.id,COALESCE(NULLIF(a.title,''),o.order_code),'',false,CASE WHEN o.buyer_id=$1 THEN 'buyer' ELSE 'seller' END,
  o.status,o.amount::text,o.currency,o.asset_id,NULL,1
 FROM pair_orders o LEFT JOIN assets a ON a.id=o.asset_id
 WHERE o.status NOT IN ('EXPIRED','CANCELLED') OR EXISTS(SELECT 1 FROM used u WHERE u.kind='order' AND u.id=o.id)
 UNION ALL
 SELECT 'job',j.id,j.title,j.summary,
  (j.client_id<>$1 AND j.visibility='nda' AND NOT EXISTS(SELECT 1 FROM job.nda_acceptances n WHERE n.job_id=j.id AND n.account_id=$1)),
  CASE WHEN j.client_id=$1 THEN 'client' ELSE 'freelancer' END,
  COALESCE(p.status,i.status),COALESCE(p.price_vnd,j.budget_max_vnd)::text,'VND',NULL,j.id,2
 FROM job.jobs j
 LEFT JOIN LATERAL (SELECT p.status,p.price_vnd FROM job.proposals p
  WHERE p.job_id=j.id AND p.freelancer_id=(CASE WHEN j.client_id=$1 THEN $2 ELSE $1 END)::uuid
  ORDER BY p.status='submitted' DESC,p.created_at DESC LIMIT 1) p ON true
 LEFT JOIN job.invitations i ON i.job_id=j.id AND i.freelancer_id=(CASE WHEN j.client_id=$1 THEN $2 ELSE $1 END)::uuid
 WHERE j.client_id IN ($1,$2) AND (p.status IS NOT NULL OR i.status IS NOT NULL)
  AND (j.deleted_at IS NULL OR EXISTS(SELECT 1 FROM used u WHERE u.kind='job' AND u.id=j.id))
  AND (j.client_id=$1 OR j.visibility='public' OR i.status IS NOT NULL
   OR EXISTS(SELECT 1 FROM job.contracts c WHERE c.job_id=j.id AND c.freelancer_id=$1)
   OR EXISTS(SELECT 1 FROM used u WHERE u.kind='job' AND u.id=j.id AND u.peer_used))
 UNION ALL
 SELECT 'asset',a.id,COALESCE(a.title,''),'',false,CASE WHEN a.owner_id=$1 THEN 'seller' ELSE 'buyer' END,
  CASE WHEN a.deleted_at IS NOT NULL THEN 'DELETED' ELSE a.sale_status END,a.price_vnd::text,'VND',a.id,NULL,3
 FROM assets a
 WHERE a.owner_id IN ($1,$2) AND ((a.deleted_at IS NULL AND a.sale_status='LISTED')
  OR EXISTS(SELECT 1 FROM used u WHERE u.kind='asset' AND u.id=a.id)
  OR EXISTS(SELECT 1 FROM pair_orders o WHERE o.asset_id=a.id))
)
SELECT x.kind,x.id,CASE WHEN x.redacted THEN x.summary ELSE x.title END,x.redacted,x.role,x.status,x.amount,x.currency,x.asset_id,x.job_id,u.at
FROM ctx x LEFT JOIN used u ON u.kind=x.kind AND u.id=x.id
WHERE ($4::text IS NULL OR (x.kind=$4 AND x.id=$5::uuid))
ORDER BY u.at DESC NULLS LAST,x.rank,x.id LIMIT 200`

// ChatContexts returns the shared contexts of viewer and peer in conversation id; filter keeps one.
func (s *Store) ChatContexts(ctx context.Context, viewer, peer, id uuid.UUID, filter *entity.ChatContextRef) ([]entity.ChatContext, error) {
	kind, ref := refParts(filter)
	rows, err := s.pool.Query(ctx, chatContextsSQL, viewer, peer, id, kind, ref)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatContexts: %w", err)
	}
	defer rows.Close()
	out := []entity.ChatContext{}
	for rows.Next() {
		var c entity.ChatContext
		if err := rows.Scan(&c.Kind, &c.ID, &c.Title, &c.Redacted, &c.Role, &c.Status, &c.Amount, &c.Currency, &c.AssetID, &c.JobID, &c.LastUsedAt); err != nil {
			return nil, fmt.Errorf("repository.ChatContexts: %w", err)
		}
		out = append(out, c)
	}
	return out, wrapChat("ChatContexts", rows.Err())
}

// messageSelect reads a message with its attachment (if any); callers append WHERE/ORDER.
const messageSelect = `SELECT m.id,m.conversation_id,m.sender_id,m.client_id,m.sequence,m.body,m.context_kind,m.context_id,m.created_at,
 f.id,f.file_name,f.size_bytes,f.mime,k.id,k.caller_id,k.callee_id,k.media,k.status,k.created_at,k.answered_at,k.ended_at
 FROM chat.messages m LEFT JOIN chat.attachments f ON f.id=m.attachment_id LEFT JOIN chat.calls k ON k.id=m.call_id`

func scanMessage(r pgx.Row) (*entity.ChatMessage, error) {
	var m entity.ChatMessage
	var kind *string
	var ref, fileID *uuid.UUID
	var fileName, mime *string
	var size *int64
	var callID, caller, callee *uuid.UUID
	var media, status *string
	var callAt *time.Time
	var answered, ended *time.Time
	if err := r.Scan(&m.ID, &m.ConversationID, &m.SenderID, &m.ClientID, &m.Sequence, &m.Body, &kind, &ref, &m.CreatedAt, &fileID, &fileName, &size, &mime,
		&callID, &caller, &callee, &media, &status, &callAt, &answered, &ended); err != nil {
		return nil, err
	}
	m.Context = contextRef(kind, ref)
	if fileID != nil {
		m.Attachment = &entity.ChatAttachment{ID: *fileID, ConversationID: m.ConversationID, UploaderID: m.SenderID, FileName: *fileName, SizeBytes: *size, MIME: *mime, Status: "ready"}
	}
	if callID != nil {
		m.Call = &entity.ChatCall{ID: *callID, ConversationID: m.ConversationID, CallerID: *caller, CalleeID: *callee, Media: *media, Status: *status, CreatedAt: *callAt, AnsweredAt: answered, EndedAt: ended}
		if answered != nil && ended != nil {
			m.Call.DurationSeconds = int64(ended.Sub(*answered).Seconds())
		}
	}
	return &m, nil
}

// ChatHistory returns 50 messages before the cursor, newest first; filter keeps one context only.
func (s *Store) ChatHistory(ctx context.Context, self, id uuid.UUID, before int64, filter *entity.ChatContextRef) ([]entity.ChatMessage, error) {
	if _, err := s.ChatPeer(ctx, self, id); err != nil {
		return nil, fmt.Errorf("repository.ChatHistory: %w", err)
	}
	kind, ref := refParts(filter)
	rows, err := s.pool.Query(ctx, messageSelect+` WHERE m.conversation_id=$1 AND ($2::bigint=0 OR m.sequence<$2)
 AND ($3::text IS NULL OR (m.context_kind=$3 AND m.context_id=$4::uuid)) ORDER BY m.sequence DESC LIMIT 50`, id, before, kind, ref)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatHistory: %w", err)
	}
	defer rows.Close()
	out := []entity.ChatMessage{}
	for rows.Next() {
		m, err := scanMessage(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.ChatHistory: %w", err)
		}
		out = append(out, *m)
	}
	return out, wrapChat("ChatHistory", rows.Err())
}

func sameAttachment(m *entity.ChatMessage, id *uuid.UUID) bool {
	if m.Attachment == nil || id == nil {
		return m.Attachment == nil && id == nil
	}
	return m.Attachment.ID == *id
}

// SendChat stores one message. The usecase has already checked that the context is shared by the
// pair; in.ContextTitle is the recipient's view of it, copied into the bell (never the body). An
// attachment must be the sender's own ready upload in this conversation, used by no other message.
func (s *Store) SendChat(ctx context.Context, in entity.ChatSend) (*entity.ChatMessage, error) {
	self, id := in.Sender, in.ConversationID
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("repository.SendChat: %w", err)
	}
	defer tx.Rollback(ctx)
	var seq int64
	err = tx.QueryRow(ctx, `SELECT last_sequence FROM chat.conversations WHERE id=$1 AND (first_user=$2 OR second_user=$2) FOR UPDATE`, id, self).Scan(&seq)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.SendChat: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.SendChat: %w", err)
	}
	if in.AttachmentID != nil {
		var ok bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM chat.attachments WHERE id=$1 AND conversation_id=$2 AND uploader_id=$3 AND status='ready')`, *in.AttachmentID, id, self).Scan(&ok); err != nil {
			return nil, fmt.Errorf("repository.SendChat: attachment: %w", err)
		}
		if !ok {
			return nil, fmt.Errorf("repository.SendChat: attachment: %w", ErrNotFound)
		}
	}
	kind, refID := refParts(in.Context)
	var msgID uuid.UUID
	// A retry with the same client_id returns the stored row; an attachment already sent with
	// another message violates its unique key, which is a conflict too.
	err = tx.QueryRow(ctx, `INSERT INTO chat.messages(conversation_id,sender_id,client_id,sequence,body,context_kind,context_id,attachment_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(sender_id,client_id) DO UPDATE SET client_id=EXCLUDED.client_id RETURNING id`, id, self, in.ClientID, seq+1, in.Body, kind, refID, in.AttachmentID).Scan(&msgID)
	if isUniqueViolation(err) {
		return nil, fmt.Errorf("repository.SendChat: %w", ErrChatConflict)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.SendChat: %w", err)
	}
	m, err := scanMessage(tx.QueryRow(ctx, messageSelect+` WHERE m.id=$1`, msgID))
	if err != nil {
		return nil, fmt.Errorf("repository.SendChat: %w", err)
	}
	if m.ConversationID != id || m.Body != in.Body || !sameRef(m.Context, in.Context) || !sameAttachment(m, in.AttachmentID) {
		return nil, fmt.Errorf("repository.SendChat: %w", ErrChatConflict)
	}
	if m.Sequence > seq {
		// A new message brings the conversation back into both inboxes.
		_, err = tx.Exec(ctx, `UPDATE chat.conversations SET last_sequence=$2,updated_at=$3,first_archived_at=NULL,second_archived_at=NULL WHERE id=$1`, id, m.Sequence, m.CreatedAt)
		if err != nil {
			return nil, fmt.Errorf("repository.SendChat: %w", err)
		}
		// Persist the recipient's bell notification atomically with the message.
		// Idempotent retries never enter this branch, so they cannot notify twice.
		var peer uuid.UUID
		var sender string
		if err = tx.QueryRow(ctx, `SELECT CASE WHEN c.first_user=$1 THEN c.second_user ELSE c.first_user END,COALESCE(NULLIF(a.display_name,''),a.username,'') FROM chat.conversations c JOIN accounts a ON a.id=$1 WHERE c.id=$2`, self, id).Scan(&peer, &sender); err != nil {
			return nil, fmt.Errorf("repository.SendChat: notification identity: %w", err)
		}
		fields := map[string]string{"conversation_id": id.String(), "sender_name": sender, "sequence": fmt.Sprint(m.Sequence)}
		if in.Context != nil {
			fields["context_kind"], fields["context_id"], fields["context_title"] = in.Context.Kind, in.Context.ID.String(), in.ContextTitle
		}
		if m.Attachment != nil {
			fields["attachment"] = "true"
		}
		data, err := json.Marshal(fields)
		if err != nil {
			return nil, fmt.Errorf("repository.SendChat: notification data: %w", err)
		}
		n, err := scan(tx.QueryRow(ctx, `INSERT INTO notification.notifications(recipient_id,kind,data,source_event_id)VALUES($1,'chat.message',$2::jsonb,$3) RETURNING `+columns, peer, string(data), "chat.message:"+m.ID.String()))
		if err != nil {
			return nil, fmt.Errorf("repository.SendChat: notification: %w", err)
		}
		m.Notification = n
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("repository.SendChat: %w", err)
	}
	return m, nil
}
func (s *Store) ReadChat(ctx context.Context, self, id uuid.UUID, sequence int64) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("repository.ReadChat: begin: %w", err)
	}
	defer tx.Rollback(ctx)
	var read int64
	err = tx.QueryRow(ctx, `UPDATE chat.conversations SET first_read=CASE WHEN first_user=$1 THEN GREATEST(first_read,LEAST($3,last_sequence)) ELSE first_read END,second_read=CASE WHEN second_user=$1 THEN GREATEST(second_read,LEAST($3,last_sequence)) ELSE second_read END WHERE id=$2 AND (first_user=$1 OR second_user=$1) RETURNING CASE WHEN first_user=$1 THEN first_read ELSE second_read END`, self, id, sequence).Scan(&read)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("repository.ReadChat: %w", ErrNotFound)
	}
	if err != nil {
		return fmt.Errorf("repository.ReadChat: %w", err)
	}
	if _, err = tx.Exec(ctx, `UPDATE notification.notifications SET read_at=now() WHERE recipient_id=$1 AND kind IN ('chat.message','chat.call_missed') AND data->>'conversation_id'=$2 AND read_at IS NULL AND (data->>'sequence')::bigint<=$3`, self, id.String(), read); err != nil {
		return fmt.Errorf("repository.ReadChat: notifications: %w", err)
	}
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("repository.ReadChat: commit: %w", err)
	}
	return nil
}

// ChatCounterpart returns the other party of ref for self: the asset's seller, the order's or the
// contract's other side, or the job's client. It does not decide visibility; the usecase checks
// ChatContexts before any conversation is created. Unknown or own refs are not found.
func (s *Store) ChatCounterpart(ctx context.Context, self uuid.UUID, ref entity.ChatContextRef) (uuid.UUID, error) {
	var peer *uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT CASE $2::text
 WHEN 'asset' THEN (SELECT owner_id FROM assets WHERE id=$3 AND deleted_at IS NULL AND owner_id<>$1)
 WHEN 'order' THEN (SELECT CASE WHEN buyer_id=$1 THEN seller_id ELSE buyer_id END FROM escrow.orders WHERE id=$3 AND $1 IN (buyer_id,seller_id))
 WHEN 'contract' THEN (SELECT CASE WHEN client_id=$1 THEN freelancer_id ELSE client_id END FROM job.contracts WHERE id=$3 AND $1 IN (client_id,freelancer_id))
 WHEN 'job' THEN (SELECT client_id FROM job.jobs WHERE id=$3 AND client_id<>$1 AND deleted_at IS NULL)
 END`, self, ref.Kind, ref.ID).Scan(&peer)
	if err != nil {
		return uuid.Nil, fmt.Errorf("repository.ChatCounterpart: %w", err)
	}
	if peer == nil {
		return uuid.Nil, fmt.Errorf("repository.ChatCounterpart: %w", ErrNotFound)
	}
	return *peer, nil
}

// ChatJobOpenToAsk reports whether self may message client about job before applying: the job is
// client's, public (ADR-012 does not hide its client), open and not deleted.
func (s *Store) ChatJobOpenToAsk(ctx context.Context, self, client, job uuid.UUID) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM job.jobs
 WHERE id=$3 AND client_id=$2 AND client_id<>$1 AND visibility='public' AND status='open' AND deleted_at IS NULL)`, self, client, job).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("repository.ChatJobOpenToAsk: %w", err)
	}
	return ok, nil
}
