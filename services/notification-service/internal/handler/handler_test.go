package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"
	"time"

	fws "github.com/fasthttp/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/websocket"
)

const secret = "test-secret"

// memStore is an in-memory usecase.Store; rows are newest first and the cursor is ignored.
type memStore struct {
	mu   sync.Mutex
	rows []entity.Notification
}

func (s *memStore) InsertMany(_ context.Context, ns []entity.Notification) ([]entity.Notification, error) {
	return ns, nil
}

func (s *memStore) List(_ context.Context, r uuid.UUID, _ *repository.Cursor, limit int) ([]entity.Notification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []entity.Notification
	for _, n := range s.rows {
		if n.RecipientID == r && len(out) < limit {
			out = append(out, n)
		}
	}
	return out, nil
}

func (s *memStore) UnreadCount(_ context.Context, r uuid.UUID) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := 0
	for _, n := range s.rows {
		if n.RecipientID == r && n.ReadAt == nil {
			c++
		}
	}
	return c, nil
}

func (s *memStore) MarkRead(_ context.Context, r, id uuid.UUID, now time.Time) (*entity.Notification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.rows {
		if s.rows[i].ID == id && s.rows[i].RecipientID == r {
			if s.rows[i].ReadAt == nil {
				s.rows[i].ReadAt = &now
			}
			n := s.rows[i]
			return &n, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (s *memStore) MarkAllRead(_ context.Context, r uuid.UUID, now time.Time) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := 0
	for i := range s.rows {
		if s.rows[i].RecipientID == r && s.rows[i].ReadAt == nil {
			s.rows[i].ReadAt = &now
			c++
		}
	}
	return c, nil
}

func (s *memStore) add(r uuid.UUID, read bool) entity.Notification {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := entity.Notification{ID: uuid.New(), RecipientID: r, Kind: "job.closed", Data: map[string]any{"job_id": "j"},
		SourceEventID: uuid.NewString(), CreatedAt: time.Now().UTC()}
	if read {
		at := time.Now().UTC()
		n.ReadAt = &at
	}
	s.rows = append([]entity.Notification{n}, s.rows...)
	return n
}

func newApp() (*fiber.App, *memStore, *websocket.Hub) {
	store, hub := &memStore{}, websocket.NewHub()
	app := fiber.New()
	New(usecase.NewNotificationUsecase(store, nil), hub).Register(app, goauth.InternalAuth(secret)) // no Ingest here, so no Pusher
	return app, store, hub
}

func signed(account uuid.UUID) http.Header {
	ts := time.Now()
	h := http.Header{}
	h.Set(goauth.HeaderUserID, account.String())
	h.Set(goauth.HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
	h.Set(goauth.HeaderInternalSignature, goauth.NewHeaderSigner(secret).Sign(account.String(), "", "", "", ts))
	return h
}

type envelope struct {
	Success bool            `json:"success"`
	Data    json.RawMessage `json:"data"`
	Error   *struct {
		Code string `json:"code"`
	} `json:"error"`
	Meta struct {
		Timestamp string `json:"timestamp"`
		RequestID string `json:"request_id"`
	} `json:"meta"`
}

func do(t *testing.T, app *fiber.App, method, path string, hdr http.Header) (int, envelope) {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	for k, v := range hdr {
		req.Header[k] = v
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var env envelope
	_ = json.Unmarshal(raw, &env)
	return resp.StatusCode, env
}

func code(env envelope) string {
	if env.Error == nil {
		return ""
	}
	return env.Error.Code
}

func TestHandler_NoSignature_401(t *testing.T) {
	app, _, _ := newApp()
	for _, r := range []struct{ method, path string }{
		{"GET", "/api/v1/me/notifications"},
		{"POST", "/api/v1/me/notifications/read-all"},
		{"POST", "/api/v1/me/notifications/" + uuid.NewString() + "/read"},
		{"GET", "/ws"}, // 401, not 426: identity is checked before the upgrade
	} {
		hdr := http.Header{}
		hdr.Set(goauth.HeaderUserID, uuid.NewString())
		if status, _ := do(t, app, r.method, r.path, hdr); status != http.StatusUnauthorized {
			t.Errorf("%s %s: status %d, want 401", r.method, r.path, status)
		}
	}
}

// InternalAuth always leaves the account id; were a route ever reached without it, the handler must
// refuse rather than act as uuid.Nil.
func TestHandler_NoAccountID_401(t *testing.T) {
	store, hub := &memStore{}, websocket.NewHub()
	app := fiber.New()
	letThrough := func(c *fiber.Ctx) error { return c.Next() } // an auth that sets no identity
	New(usecase.NewNotificationUsecase(store, nil), hub).Register(app, letThrough)
	store.add(uuid.Nil, false)

	for _, r := range []struct{ method, path string }{
		{"GET", "/api/v1/me/notifications"},
		{"POST", "/api/v1/me/notifications/read-all"},
		{"POST", "/api/v1/me/notifications/" + uuid.NewString() + "/read"},
	} {
		if status, env := do(t, app, r.method, r.path, nil); status != http.StatusUnauthorized || code(env) != "UNAUTHORIZED" {
			t.Errorf("%s %s: status %d code %q, want 401 UNAUTHORIZED", r.method, r.path, status, code(env))
		}
	}
	_, resp, err := dial(t, listen(t, app), nil)
	if !errors.Is(err, fws.ErrBadHandshake) || resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("websocket: got err %v, resp %v; want a refused handshake with 401", err, resp)
	}
	if n := hub.Connections(uuid.Nil.String()); n != 0 {
		t.Fatalf("hub has %d sockets for uuid.Nil, want none", n)
	}
}

func TestHandler_OldWSPath_404(t *testing.T) {
	app, _, _ := newApp()
	me := uuid.New()
	upgrade := signed(me)
	for k, v := range map[string]string{"Connection": "Upgrade", "Upgrade": "websocket",
		"Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ=="} {
		upgrade.Set(k, v)
	}
	// a plain GET too: an upgrade check mounted on the /ws prefix would answer it 426
	for name, hdr := range map[string]http.Header{"plain": signed(me), "upgrade": upgrade} {
		if status, _ := do(t, app, "GET", "/ws/"+me.String(), hdr); status != http.StatusNotFound {
			t.Errorf("%s GET /ws/<id>: status %d, want 404 (the route is gone)", name, status)
		}
	}
}

func TestHandler_List_EnvelopeAndUnreadCount(t *testing.T) {
	app, store, _ := newApp()
	me, other := uuid.New(), uuid.New()
	store.add(me, true)
	unread := store.add(me, false)
	store.add(other, false)

	status, env := do(t, app, "GET", "/api/v1/me/notifications", signed(me))
	if status != http.StatusOK || !env.Success || env.Meta.RequestID == "" || env.Meta.Timestamp == "" {
		t.Fatalf("status %d, envelope %+v", status, env)
	}
	var page struct {
		Items       []map[string]any `json:"items"`
		UnreadCount *int             `json:"unread_count"`
	}
	if err := json.Unmarshal(env.Data, &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 2 || page.UnreadCount == nil || *page.UnreadCount != 1 || page.Items[0]["id"] != unread.ID.String() {
		t.Fatalf("data %s, want my 2 items newest first and unread_count 1", env.Data)
	}
	for _, it := range page.Items {
		if _, leaked := it["recipient_id"]; leaked {
			t.Fatalf("item exposes recipient_id: %v", it)
		}
	}
}

func TestHandler_List_Limit51_400(t *testing.T) {
	app, _, _ := newApp()
	me := uuid.New()
	for _, q := range []string{"51", "0", "-1", "abc"} {
		if status, env := do(t, app, "GET", "/api/v1/me/notifications?limit="+q, signed(me)); status != http.StatusBadRequest || code(env) != "VALIDATION_ERROR" {
			t.Errorf("limit=%s: status %d code %q, want 400 VALIDATION_ERROR", q, status, code(env))
		}
	}
	if status, _ := do(t, app, "GET", "/api/v1/me/notifications?limit=50", signed(me)); status != http.StatusOK {
		t.Fatalf("limit=50: status %d, want 200", status)
	}
}

func TestHandler_ReadAll_RouteNotShadowedByID(t *testing.T) {
	app, store, _ := newApp()
	me, other := uuid.New(), uuid.New()
	store.add(me, false)
	store.add(me, false)
	store.add(me, true)
	store.add(other, false)

	status, env := do(t, app, "POST", "/api/v1/me/notifications/read-all", signed(me))
	if status != http.StatusOK {
		t.Fatalf("status %d code %q, want 200 (read-all must not be taken as an id)", status, code(env))
	}
	var got struct {
		Updated *int `json:"updated"`
	}
	if err := json.Unmarshal(env.Data, &got); err != nil || got.Updated == nil || *got.Updated != 2 {
		t.Fatalf("data %s, want {updated: 2}", env.Data)
	}
	if n, _ := store.UnreadCount(context.Background(), other); n != 1 {
		t.Fatal("read-all must not touch another account's notifications")
	}
}

func TestHandler_MarkRead_BadIDOrOthers_400Or404(t *testing.T) {
	app, store, _ := newApp()
	me, other := uuid.New(), uuid.New()
	mine, theirs := store.add(me, false), store.add(other, false)

	for _, tc := range []struct {
		id     string
		status int
		code   string
	}{
		{"not-a-uuid", http.StatusBadRequest, "VALIDATION_ERROR"},
		{theirs.ID.String(), http.StatusNotFound, "NOT_FOUND"},
		{uuid.NewString(), http.StatusNotFound, "NOT_FOUND"},
	} {
		if status, env := do(t, app, "POST", "/api/v1/me/notifications/"+tc.id+"/read", signed(me)); status != tc.status || code(env) != tc.code {
			t.Errorf("id %s: status %d code %q, want %d %s", tc.id, status, code(env), tc.status, tc.code)
		}
	}

	status, env := do(t, app, "POST", "/api/v1/me/notifications/"+mine.ID.String()+"/read", signed(me))
	var n struct {
		ID     string  `json:"id"`
		ReadAt *string `json:"read_at"`
	}
	_ = json.Unmarshal(env.Data, &n)
	if status != http.StatusOK || n.ID != mine.ID.String() || n.ReadAt == nil {
		t.Fatalf("own notification: status %d data %s, want 200 with read_at set", status, env.Data)
	}
}

// listen serves app on a real port, which the websocket handshake needs.
func listen(t *testing.T, app *fiber.App) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go func() { _ = app.Listener(ln) }()
	t.Cleanup(func() { _ = app.Shutdown() })
	return ln.Addr().String()
}

func dial(t *testing.T, addr string, hdr http.Header) (*fws.Conn, *http.Response, error) {
	t.Helper()
	d := fws.Dialer{HandshakeTimeout: 3 * time.Second}
	c, resp, err := d.Dial("ws://"+addr+"/ws", hdr)
	if c != nil {
		t.Cleanup(func() { _ = c.Close() })
	}
	return c, resp, err
}

func waitConns(t *testing.T, hub *websocket.Hub, user string, want int) {
	t.Helper()
	for i := 0; i < 100 && hub.Connections(user) != want; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if got := hub.Connections(user); got != want {
		t.Fatalf("hub has %d connections for the user, want %d", got, want)
	}
}

func TestWS_UnsignedUserHeader_401(t *testing.T) {
	app, _, hub := newApp()
	addr := listen(t, app)
	victim := uuid.New()
	hdr := http.Header{}
	hdr.Set(goauth.HeaderUserID, victim.String())

	_, resp, err := dial(t, addr, hdr)
	if !errors.Is(err, fws.ErrBadHandshake) || resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("got err %v, resp %v; want a refused handshake with 401", err, resp)
	}
	if hub.Connections(victim.String()) != 0 {
		t.Fatal("an unsigned request must not register a socket")
	}
}

func TestWS_Signed_ReceivesBroadcast(t *testing.T) {
	app, _, hub := newApp()
	addr := listen(t, app)
	me := uuid.New()

	c, _, err := dial(t, addr, signed(me))
	if err != nil {
		t.Fatal(err)
	}
	waitConns(t, hub, me.String(), 1)
	payload := `{"type":"notification","notification":{"id":"` + uuid.NewString() + `","kind":"job.closed","data":{},"created_at":"2026-10-19T08:30:00Z","read_at":null}}`
	hub.Broadcast(me.String(), []byte(payload))

	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	kind, msg, err := c.ReadMessage()
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Type string `json:"type"`
	}
	if kind != fws.TextMessage || json.Unmarshal(msg, &got) != nil || got.Type != "notification" || string(msg) != payload {
		t.Fatalf("got frame %d %s, want the broadcast text", kind, msg)
	}
}

// The client never sends; a frame over 512 bytes ends the socket (1009) instead of being read.
func TestWS_FrameOver512Bytes_Closed1009(t *testing.T) {
	app, _, hub := newApp()
	addr := listen(t, app)
	me := uuid.New()
	c, _, err := dial(t, addr, signed(me))
	if err != nil {
		t.Fatal(err)
	}
	waitConns(t, hub, me.String(), 1)
	if err := c.WriteMessage(fws.TextMessage, make([]byte, 1024)); err != nil {
		t.Fatal(err)
	}
	_ = c.SetReadDeadline(time.Now().Add(2 * time.Second))
	_, _, err = c.ReadMessage()
	var ce *fws.CloseError
	if !errors.As(err, &ce) || ce.Code != fws.CloseMessageTooBig {
		t.Fatalf("got %v, want close code 1009", err)
	}
	waitConns(t, hub, me.String(), 0)
}

func TestWS_EleventhSocket_Closed4008(t *testing.T) {
	app, _, hub := newApp()
	addr := listen(t, app)
	me := uuid.New()
	for i := 0; i < websocket.MaxConnsPerUser; i++ {
		if _, _, err := dial(t, addr, signed(me)); err != nil {
			t.Fatalf("socket %d: %v", i+1, err)
		}
	}
	waitConns(t, hub, me.String(), websocket.MaxConnsPerUser)

	c, _, err := dial(t, addr, signed(me))
	if err != nil {
		t.Fatalf("the 11th handshake itself succeeds, then the socket is closed: %v", err)
	}
	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	_, _, err = c.ReadMessage()
	var ce *fws.CloseError
	if !errors.As(err, &ce) || ce.Code != 4008 {
		t.Fatalf("got %v, want close code 4008", err)
	}
	if got := hub.Connections(me.String()); got != websocket.MaxConnsPerUser {
		t.Fatalf("hub has %d connections, want %d", got, websocket.MaxConnsPerUser)
	}
}
