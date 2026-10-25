package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrChatConflict = errors.New("client_id already used for another message")

func (s *Store) ChatUsers(ctx context.Context, self uuid.UUID, query string) ([]entity.ChatUser, error) {
	rows, err := s.pool.Query(ctx, `WITH terms AS (
 SELECT to_tsquery('simple',COALESCE(string_agg(quote_literal(term)||':*',' & '),'')) AS query
 FROM unnest(tsvector_to_array(to_tsvector('simple',chat.normalized_search($2)))) AS term
 ) SELECT a.id,COALESCE(NULLIF(a.display_name,''),a.username),a.username FROM accounts a CROSS JOIN terms
 WHERE a.id<>$1 AND a.deleted_at IS NULL AND a.is_active AND NOT a.is_banned AND
 (lower(a.username) ^@ lower($2)
 OR to_tsvector('simple',chat.normalized_search(a.username||' '||COALESCE(a.display_name,''))) @@ terms.query
 OR EXISTS(SELECT 1 FROM account_wallets w WHERE w.account_id=a.id AND lower(w.wallet_address) ^@ lower($2)))
 ORDER BY a.username LIMIT 20`, self, query)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatUsers: %w", err)
	}
	defer rows.Close()
	out := []entity.ChatUser{}
	for rows.Next() {
		var u entity.ChatUser
		if err := rows.Scan(&u.ID, &u.Name, &u.Username); err != nil {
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
func (s *Store) Chats(ctx context.Context, self uuid.UUID) ([]entity.Conversation, error) {
	return s.chatConversations(ctx, self, nil)
}
func (s *Store) ChatConversation(ctx context.Context, self, id uuid.UUID) (*entity.Conversation, error) {
	out, err := s.chatConversations(ctx, self, &id)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatConversation: %w", err)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("repository.ChatConversation: %w", ErrNotFound)
	}
	return &out[0], nil
}
func (s *Store) chatConversations(ctx context.Context, self uuid.UUID, id *uuid.UUID) ([]entity.Conversation, error) {
	rows, err := s.pool.Query(ctx, `SELECT c.id,a.id,COALESCE(NULLIF(a.display_name,''),a.username),a.username,a.last_seen_at,COALESCE(m.body,''), (SELECT count(*) FROM chat.messages n WHERE n.conversation_id=c.id AND n.sender_id<>$1 AND n.sequence>CASE WHEN c.first_user=$1 THEN c.first_read ELSE c.second_read END),CASE WHEN c.first_user=$1 THEN c.second_read ELSE c.first_read END,c.updated_at FROM chat.conversations c JOIN accounts a ON a.id=CASE WHEN c.first_user=$1 THEN c.second_user ELSE c.first_user END LEFT JOIN chat.messages m ON m.conversation_id=c.id AND m.sequence=c.last_sequence WHERE (c.first_user=$1 OR c.second_user=$1) AND a.deleted_at IS NULL AND a.is_active AND NOT a.is_banned AND ($2::uuid IS NULL OR c.id=$2) ORDER BY c.updated_at DESC,c.id DESC LIMIT 100`, self, id)
	if err != nil {
		return nil, fmt.Errorf("repository.Chats: %w", err)
	}
	defer rows.Close()
	out := []entity.Conversation{}
	for rows.Next() {
		var c entity.Conversation
		if err := rows.Scan(&c.ID, &c.Peer.ID, &c.Peer.Name, &c.Peer.Username, &c.Peer.LastSeenAt, &c.LastMessage, &c.Unread, &c.PeerRead, &c.UpdatedAt); err != nil {
			return nil, fmt.Errorf("repository.Chats: %w", err)
		}
		out = append(out, c)
	}
	return out, wrapChat("Chats", rows.Err())
}
func (s *Store) ChatPeer(ctx context.Context, self, id uuid.UUID) (uuid.UUID, error) {
	var peer uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT CASE WHEN first_user=$1 THEN second_user ELSE first_user END FROM chat.conversations WHERE id=$2 AND (first_user=$1 OR second_user=$1)`, self, id).Scan(&peer)
	if errors.Is(err, pgx.ErrNoRows) {
		return peer, fmt.Errorf("repository.ChatPeer: %w", ErrNotFound)
	}
	return peer, wrapChat("ChatPeer", err)
}
func (s *Store) ChatHistory(ctx context.Context, self, id uuid.UUID, before int64) ([]entity.ChatMessage, error) {
	if _, err := s.ChatPeer(ctx, self, id); err != nil {
		return nil, fmt.Errorf("repository.ChatHistory: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT id,conversation_id,sender_id,client_id,sequence,body,created_at FROM chat.messages WHERE conversation_id=$1 AND ($2::bigint=0 OR sequence<$2) ORDER BY sequence DESC LIMIT 50`, id, before)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatHistory: %w", err)
	}
	defer rows.Close()
	out := []entity.ChatMessage{}
	for rows.Next() {
		var m entity.ChatMessage
		if err := rows.Scan(&m.ID, &m.ConversationID, &m.SenderID, &m.ClientID, &m.Sequence, &m.Body, &m.CreatedAt); err != nil {
			return nil, fmt.Errorf("repository.ChatHistory: %w", err)
		}
		out = append(out, m)
	}
	return out, wrapChat("ChatHistory", rows.Err())
}
func (s *Store) SendChat(ctx context.Context, self, id, client uuid.UUID, body string) (*entity.ChatMessage, error) {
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
	var m entity.ChatMessage
	err = tx.QueryRow(ctx, `INSERT INTO chat.messages(conversation_id,sender_id,client_id,sequence,body) VALUES($1,$2,$3,$4,$5) ON CONFLICT(sender_id,client_id) DO UPDATE SET client_id=EXCLUDED.client_id RETURNING id,conversation_id,sender_id,client_id,sequence,body,created_at`, id, self, client, seq+1, body).Scan(&m.ID, &m.ConversationID, &m.SenderID, &m.ClientID, &m.Sequence, &m.Body, &m.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("repository.SendChat: %w", err)
	}
	if m.ConversationID != id || m.Body != body {
		return nil, fmt.Errorf("repository.SendChat: %w", ErrChatConflict)
	}
	if m.Sequence > seq {
		_, err = tx.Exec(ctx, `UPDATE chat.conversations SET last_sequence=$2,updated_at=$3 WHERE id=$1`, id, m.Sequence, m.CreatedAt)
		if err != nil {
			return nil, fmt.Errorf("repository.SendChat: %w", err)
		}
		// Persist the recipient's bell notification atomically with the message.
		// Idempotent retries never enter this branch, so they cannot notify twice.
		var peer uuid.UUID
		var sender string
		if err = tx.QueryRow(ctx, `SELECT CASE WHEN c.first_user=$1 THEN c.second_user ELSE c.first_user END,COALESCE(NULLIF(a.display_name,''),a.username) FROM chat.conversations c JOIN accounts a ON a.id=$1 WHERE c.id=$2`, self, id).Scan(&peer, &sender); err != nil {
			return nil, fmt.Errorf("repository.SendChat: notification identity: %w", err)
		}
		data, err := json.Marshal(map[string]string{"conversation_id": id.String(), "sender_name": sender, "sequence": fmt.Sprint(m.Sequence)})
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
	return &m, nil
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
	if _, err = tx.Exec(ctx, `UPDATE notification.notifications SET read_at=now() WHERE recipient_id=$1 AND kind='chat.message' AND data->>'conversation_id'=$2 AND read_at IS NULL AND (data->>'sequence')::bigint<=$3`, self, id.String(), read); err != nil {
		return fmt.Errorf("repository.ReadChat: notifications: %w", err)
	}
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("repository.ReadChat: commit: %w", err)
	}
	return nil
}
