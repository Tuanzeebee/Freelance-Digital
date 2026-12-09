package repository

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Minimal read-only shapes of the other services' tables that ChatContexts reads (ADR-034). They
// are created only in the disposable CHAT_TEST_DATABASE_URL database.
const chatContextStubs = `
CREATE TABLE IF NOT EXISTS assets(id uuid PRIMARY KEY,owner_id uuid NOT NULL,title varchar(200),sale_status varchar(16) NOT NULL DEFAULT 'DRAFT',price_vnd bigint,deleted_at timestamptz);
CREATE SCHEMA IF NOT EXISTS escrow;
CREATE TABLE IF NOT EXISTS escrow.orders(id uuid PRIMARY KEY,order_code text NOT NULL,buyer_id uuid NOT NULL,seller_id uuid NOT NULL,asset_id uuid NOT NULL,status text NOT NULL,amount numeric(78,0) NOT NULL,currency text NOT NULL);
CREATE SCHEMA IF NOT EXISTS job;
CREATE TABLE IF NOT EXISTS job.jobs(id uuid PRIMARY KEY,client_id uuid NOT NULL,title text NOT NULL DEFAULT '',summary text NOT NULL DEFAULT '',visibility text NOT NULL DEFAULT 'public',budget_max_vnd bigint,deleted_at timestamptz);
ALTER TABLE job.jobs ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open';
CREATE TABLE IF NOT EXISTS job.proposals(id uuid PRIMARY KEY,job_id uuid NOT NULL,freelancer_id uuid NOT NULL,status text NOT NULL,price_vnd bigint NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS job.invitations(id uuid PRIMARY KEY,job_id uuid NOT NULL,freelancer_id uuid NOT NULL,status text NOT NULL);
CREATE TABLE IF NOT EXISTS job.contracts(id uuid PRIMARY KEY,job_id uuid NOT NULL,client_id uuid NOT NULL,freelancer_id uuid NOT NULL,status text NOT NULL);
CREATE TABLE IF NOT EXISTS job.contract_milestones(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_id uuid NOT NULL,amount_vnd bigint NOT NULL);
CREATE TABLE IF NOT EXISTS job.nda_acceptances(job_id uuid NOT NULL,account_id uuid NOT NULL);`

type chatPair struct{ a, b, conv uuid.UUID }

func newChatPair(t *testing.T, ctx context.Context, pool *pgxpool.Pool, s *Store) chatPair {
	t.Helper()
	a, b := uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{a, b} {
		if _, err := pool.Exec(ctx, `INSERT INTO accounts(id,username) VALUES($1,$2)`, id, id.String()); err != nil {
			t.Fatal(err)
		}
	}
	conv, err := s.OpenChat(ctx, a, b)
	if err != nil {
		t.Fatal(err)
	}
	return chatPair{a, b, conv}
}

func contextsByID(t *testing.T, ctx context.Context, s *Store, viewer, peer, conv uuid.UUID) map[uuid.UUID]entity.ChatContext {
	t.Helper()
	out, err := s.ChatContexts(ctx, viewer, peer, conv, nil)
	if err != nil {
		t.Fatal(err)
	}
	m := map[uuid.UUID]entity.ChatContext{}
	for _, c := range out {
		m[c.ID] = c
	}
	return m
}

func mustExec(t *testing.T, ctx context.Context, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(ctx, sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func TestChatContexts_AssetsAndOrders_SharedBySellerAndBuyer(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	mustExec(t, ctx, pool, chatContextStubs)
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	seller, buyer := p.a, p.b
	listed1, listed2, draft, sold := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	mustExec(t, ctx, pool, `INSERT INTO assets(id,owner_id,title,sale_status,price_vnd) VALUES($1,$5,'Logo A','LISTED',100000),($2,$5,'Logo B','LISTED',200000),($3,$5,'Draft','DRAFT',NULL),($4,$5,'Sold','PAUSED',300000)`, listed1, listed2, draft, sold, seller)
	order, expired := uuid.New(), uuid.New()
	mustExec(t, ctx, pool, `INSERT INTO escrow.orders(id,order_code,buyer_id,seller_id,asset_id,status,amount,currency) VALUES($1,'ORD1',$2,$3,$4,'CLAIM_WINDOW',300000,'VND'),($5,'ORD2',$2,$3,$4,'EXPIRED',300000,'VND')`, order, buyer, seller, sold, expired)

	got := contextsByID(t, ctx, s, buyer, seller, p.conv)
	if got[listed1].Role != "buyer" || got[listed2].Title != "Logo B" || got[sold].Kind != "asset" {
		t.Fatalf("buyer contexts: %+v", got)
	}
	if _, ok := got[draft]; ok {
		t.Fatal("unlisted asset leaked")
	}
	if o := got[order]; o.Kind != "order" || o.Role != "buyer" || o.Status != "CLAIM_WINDOW" || o.AssetID == nil || *o.AssetID != sold || o.Amount == nil || *o.Amount != "300000" {
		t.Fatalf("order context: %+v", o)
	}
	if _, ok := got[expired]; ok {
		t.Fatal("expired order listed before it was referenced")
	}
	if c := contextsByID(t, ctx, s, seller, buyer, p.conv)[order]; c.Role != "seller" {
		t.Fatalf("seller role: %+v", c)
	}
	// A third party talking to the seller sees the seller's listings but not the pair's order.
	q := newChatPair(t, ctx, pool, s)
	if _, ok := contextsByID(t, ctx, s, q.b, q.a, q.conv)[order]; ok {
		t.Fatal("order visible to a third party")
	}

	// Tagged messages, history filter, last use and the bell copy of the context.
	ref := &entity.ChatContextRef{Kind: "asset", ID: listed1}
	if _, err := sendChat(s, ctx, buyer, p.conv, uuid.New(), "about A", ref, "Logo A"); err != nil {
		t.Fatal(err)
	}
	if _, err := sendChat(s, ctx, buyer, p.conv, uuid.New(), "general", nil, ""); err != nil {
		t.Fatal(err)
	}
	only, err := s.ChatHistory(ctx, seller, p.conv, 0, ref)
	if err != nil || len(only) != 1 || only[0].Body != "about A" || only[0].Context == nil || *only[0].Context != *ref {
		t.Fatalf("filtered history: %+v %v", only, err)
	}
	if got := contextsByID(t, ctx, s, seller, buyer, p.conv)[listed1]; got.LastUsedAt == nil {
		t.Fatal("used context has no last_used_at")
	}
	var data map[string]string
	if err := pool.QueryRow(ctx, `SELECT data FROM notification.notifications WHERE recipient_id=$1 AND data->>'context_id'=$2`, seller, listed1.String()).Scan(&data); err != nil || data["context_title"] != "Logo A" || data["context_kind"] != "asset" {
		t.Fatalf("bell context: %v %v", data, err)
	}
	// Retrying the same client_id with another context is a conflict, not a silent change.
	client := uuid.New()
	if _, err := sendChat(s, ctx, buyer, p.conv, client, "x", ref, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := sendChat(s, ctx, buyer, p.conv, client, "x", nil, ""); err == nil {
		t.Fatal("context change on retry accepted")
	}
}

func TestChatContexts_Jobs_RespectConfidentiality(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	mustExec(t, ctx, pool, chatContextStubs)
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	client, freelancer := p.a, p.b
	public, anon, nda, other := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	mustExec(t, ctx, pool, `INSERT INTO job.jobs(id,client_id,title,summary,visibility,budget_max_vnd) VALUES
 ($1,$5,'Public job','','public',5000000),($2,$5,'Anon job','','anonymous',5000000),($3,$5,'Secret title','Public summary','nda',9000000),($4,$5,'No relation','','public',1)`, public, anon, nda, other, client)
	mustExec(t, ctx, pool, `INSERT INTO job.proposals(id,job_id,freelancer_id,status,price_vnd) VALUES(gen_random_uuid(),$1,$3,'submitted',4000000),(gen_random_uuid(),$2,$3,'withdrawn',3000000)`, public, anon, freelancer)
	mustExec(t, ctx, pool, `INSERT INTO job.invitations(id,job_id,freelancer_id,status) VALUES(gen_random_uuid(),$1,$2,'invited')`, nda, freelancer)
	contract := uuid.New()
	mustExec(t, ctx, pool, `INSERT INTO job.contracts(id,job_id,client_id,freelancer_id,status) VALUES($1,$2,$3,$4,'signed')`, contract, public, client, freelancer)
	mustExec(t, ctx, pool, `INSERT INTO job.contract_milestones(contract_id,amount_vnd) VALUES($1,1000000),($1,2000000)`, contract)

	mine := contextsByID(t, ctx, s, client, freelancer, p.conv)
	if mine[public].Role != "client" || mine[public].Status != "submitted" || mine[public].Amount == nil || *mine[public].Amount != "4000000" || mine[anon].Status != "withdrawn" || mine[nda].Title != "Secret title" || mine[nda].Redacted {
		t.Fatalf("client contexts: %+v", mine)
	}
	if c := mine[contract]; c.Kind != "contract" || c.Amount == nil || *c.Amount != "3000000" || c.JobID == nil || *c.JobID != public {
		t.Fatalf("contract: %+v", c)
	}
	if _, ok := mine[other]; ok {
		t.Fatal("unrelated job listed")
	}
	theirs := contextsByID(t, ctx, s, freelancer, client, p.conv)
	if _, ok := theirs[anon]; ok {
		t.Fatal("anonymous job revealed its client to the freelancer")
	}
	if n := theirs[nda]; n.Title != "Public summary" || !n.Redacted || n.Role != "freelancer" {
		t.Fatalf("nda job not redacted: %+v", n)
	}
	if _, ok := theirs[public]; !ok {
		t.Fatal("public job missing for freelancer")
	}
	// Once the client tags the anonymous job, it is no longer a secret from this freelancer.
	if _, err := sendChat(s, ctx, client, p.conv, uuid.New(), "about the anon job", &entity.ChatContextRef{Kind: "job", ID: anon}, ""); err != nil {
		t.Fatal(err)
	}
	if _, ok := contextsByID(t, ctx, s, freelancer, client, p.conv)[anon]; !ok {
		t.Fatal("client-tagged anonymous job still hidden")
	}
	mustExec(t, ctx, pool, `INSERT INTO job.nda_acceptances(job_id,account_id) VALUES($1,$2)`, nda, freelancer)
	if n := contextsByID(t, ctx, s, freelancer, client, p.conv)[nda]; n.Title != "Secret title" || n.Redacted {
		t.Fatalf("nda title after acceptance: %+v", n)
	}
	one, err := s.ChatContexts(ctx, freelancer, client, p.conv, &entity.ChatContextRef{Kind: "job", ID: other})
	if err != nil || len(one) != 0 {
		t.Fatalf("filter returned an unshared job: %+v %v", one, err)
	}
}

func TestChatArchive_PerParticipant_NewMessageRestores(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	has := func(viewer uuid.UUID, archived bool) bool {
		list, err := s.Chats(ctx, viewer, archived)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range list {
			if c.ID == p.conv {
				return c.Archived == archived
			}
		}
		return false
	}
	if err := s.ArchiveChat(ctx, p.a, p.conv, true); err != nil {
		t.Fatal(err)
	}
	if has(p.a, false) || !has(p.a, true) || !has(p.b, false) {
		t.Fatal("archive is not per participant")
	}
	if err := s.ArchiveChat(ctx, uuid.New(), p.conv, true); err == nil {
		t.Fatal("outsider archived the conversation")
	}
	if _, err := sendChat(s, ctx, p.b, p.conv, uuid.New(), "ping", nil, ""); err != nil {
		t.Fatal(err)
	}
	if !has(p.a, false) {
		t.Fatal("new message did not restore the conversation to the inbox")
	}
	if err := s.ArchiveChat(ctx, p.a, p.conv, true); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveChat(ctx, p.a, p.conv, false); err != nil || !has(p.a, false) {
		t.Fatal("unarchive failed")
	}
}

func TestChatJobOpenToAsk_OnlyPublicOpenJobOfThatClient(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	mustExec(t, ctx, pool, chatContextStubs)
	s := NewStore(pool)
	client, freelancer := uuid.New(), uuid.New()
	public, anon, nda, closed, deleted := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	mustExec(t, ctx, pool, `INSERT INTO job.jobs(id,client_id,visibility,status,deleted_at) VALUES
 ($1,$6,'public','open',NULL),($2,$6,'anonymous','open',NULL),($3,$6,'nda','open',NULL),($4,$6,'public','closed',NULL),($5,$6,'public','open',now())`, public, anon, nda, closed, deleted, client)
	if ok, err := s.ChatJobOpenToAsk(ctx, freelancer, client, public); err != nil || !ok {
		t.Fatalf("public open job: %v %v", ok, err)
	}
	cases := []struct {
		name              string
		self, client, job uuid.UUID
	}{
		{"anonymous", freelancer, client, anon}, {"nda", freelancer, client, nda}, {"closed", freelancer, client, closed},
		{"deleted", freelancer, client, deleted}, {"own job", client, client, public}, {"wrong client", freelancer, uuid.New(), public},
	}
	for _, c := range cases {
		if ok, err := s.ChatJobOpenToAsk(ctx, c.self, c.client, c.job); err != nil || ok {
			t.Fatalf("%s: %v %v", c.name, ok, err)
		}
	}
}

func TestChatCounterpart_EachKind_OtherParty(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	mustExec(t, ctx, pool, chatContextStubs)
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	asset, order, job, contract := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	mustExec(t, ctx, pool, `INSERT INTO assets(id,owner_id,title,sale_status) VALUES($1,$2,'A','LISTED')`, asset, p.a)
	mustExec(t, ctx, pool, `INSERT INTO escrow.orders(id,order_code,buyer_id,seller_id,asset_id,status,amount,currency) VALUES($1,'O',$2,$3,$4,'COMPLETED',1,'VND')`, order, p.b, p.a, asset)
	mustExec(t, ctx, pool, `INSERT INTO job.jobs(id,client_id,title) VALUES($1,$2,'J')`, job, p.a)
	mustExec(t, ctx, pool, `INSERT INTO job.contracts(id,job_id,client_id,freelancer_id,status) VALUES($1,$2,$3,$4,'signed')`, contract, job, p.a, p.b)
	for _, ref := range []entity.ChatContextRef{{Kind: "asset", ID: asset}, {Kind: "order", ID: order}, {Kind: "job", ID: job}, {Kind: "contract", ID: contract}} {
		got, err := s.ChatCounterpart(ctx, p.b, ref)
		if err != nil || got != p.a {
			t.Fatalf("%s: %v %v", ref.Kind, got, err)
		}
	}
	if got, err := s.ChatCounterpart(ctx, p.a, entity.ChatContextRef{Kind: "contract", ID: contract}); err != nil || got != p.b {
		t.Fatalf("contract from client side: %v %v", got, err)
	}
	// Own asset, own job and someone else's order have no counterpart.
	stranger := uuid.New()
	for _, c := range []struct {
		self uuid.UUID
		ref  entity.ChatContextRef
	}{{p.a, entity.ChatContextRef{Kind: "asset", ID: asset}}, {p.a, entity.ChatContextRef{Kind: "job", ID: job}}, {stranger, entity.ChatContextRef{Kind: "order", ID: order}}} {
		if _, err := s.ChatCounterpart(ctx, c.self, c.ref); err == nil {
			t.Fatalf("counterpart for %+v", c)
		}
	}
}

func TestChatRepository_AccountWithoutUsername_ListedSearchableAndCanSend(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	mustExec(t, ctx, pool, string(mustRead(t, "0007_chat_search_null_username.up.sql")))
	s := NewStore(pool)
	a, b := uuid.New(), uuid.New()
	tag := a.String()[:8]
	mustExec(t, ctx, pool, `INSERT INTO accounts(id,username) VALUES($1,$2)`, a, a.String())
	mustExec(t, ctx, pool, `INSERT INTO accounts(id,username,display_name) VALUES($1,NULL,$2)`, b, "Khong Ten "+tag)
	found, err := s.ChatUsers(ctx, a, "khong ten "+tag)
	if err != nil || len(found) != 1 || found[0].ID != b || found[0].Username != "" {
		t.Fatalf("search: %+v %v", found, err)
	}
	conv, err := s.OpenChat(ctx, a, b)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := sendChat(s, ctx, b, conv, uuid.New(), "hi", nil, ""); err != nil {
		t.Fatalf("send from an account without username: %v", err)
	}
	list, err := s.Chats(ctx, a, false)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	for _, c := range list {
		if c.ID == conv && c.Peer.Name == "Khong Ten "+tag && c.Peer.Username == "" {
			return
		}
	}
	t.Fatalf("conversation missing: %+v", list)
}

func mustRead(t *testing.T, migration string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", "migrations", migration))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func sendChat(s *Store, ctx context.Context, sender, conv, client uuid.UUID, body string, ref *entity.ChatContextRef, title string) (*entity.ChatMessage, error) {
	return s.SendChat(ctx, entity.ChatSend{Sender: sender, ConversationID: conv, ClientID: client, Body: body, Context: ref, ContextTitle: title})
}
