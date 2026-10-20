package proxy

import (
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	fws "github.com/fasthttp/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/websocket/v2"
	"github.com/golang-jwt/jwt/v5"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// signed stands in for the identity headers goauth.Middleware sets and signs.
var signed = map[string]string{
	goauth.HeaderUserID:            "7c0a0000-0000-4000-8000-000000000001",
	goauth.HeaderUsername:          "alice",
	goauth.HeaderUserRoles:         "CLIENT",
	goauth.HeaderUserWallet:        "0xabc",
	goauth.HeaderInternalTimestamp: "1760000000",
	goauth.HeaderInternalSignature: "sig",
	goauth.HeaderUserAMR:           "pwd",
	goauth.HeaderUserAMRSignature:  "amr-sig",
}

// wsAuth plays cfg.RequireAuth: "Bearer good" passes with claims expiring at exp and the signed
// identity headers on the request, like the real middleware; anything else is 401.
func wsAuth(exp time.Time) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if c.Get(fiber.HeaderAuthorization) != "Bearer good" {
			return c.SendStatus(fiber.StatusUnauthorized)
		}
		claims := &goauth.AccessClaims{}
		claims.ExpiresAt = &jwt.NumericDate{Time: exp}
		c.Locals(goauth.LocalClaims, claims)
		for k, v := range signed {
			c.Request().Header.Set(k, v)
		}
		return c.Next()
	}
}

var quiet = fiber.Config{DisableStartupMessage: true}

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

// fakeNotif is notification-service's GET /ws: it hands over each dial's headers, then runs fn.
func fakeNotif(t *testing.T, fn func(*websocket.Conn)) (base string, dials <-chan http.Header) {
	t.Helper()
	got := make(chan http.Header, 16)
	app := fiber.New(quiet)
	app.Get("/ws", func(c *fiber.Ctx) error {
		h := http.Header{}
		c.Request().Header.VisitAll(func(k, v []byte) { h.Add(string(k), string(v)) })
		got <- h
		return c.Next()
	}, websocket.New(fn))
	return "http://" + listen(t, app), got
}

// holdOpen keeps the upstream socket until the gateway closes it, then reports on closed.
func holdOpen(closed chan<- struct{}) func(*websocket.Conn) {
	return func(c *websocket.Conn) {
		for {
			if _, _, err := c.ReadMessage(); err != nil {
				closed <- struct{}{}
				return
			}
		}
	}
}

// gateway serves the real routing table in front of notifBase and returns its WS URL.
func gateway(t *testing.T, notifBase string, exp time.Time) (*fiber.App, string) {
	t.Helper()
	app := fiber.New(quiet)
	Register(app, Config{NotificationServiceURL: notifBase, RequireAuth: wsAuth(exp), OptionalAuth: optionalAuth})
	return app, "ws://" + listen(t, app) + "/api/v1/ws"
}

func dialWS(t *testing.T, url string, protocols ...string) (*fws.Conn, *http.Response, error) {
	t.Helper()
	d := fws.Dialer{HandshakeTimeout: 3 * time.Second, Subprotocols: protocols}
	c, resp, err := d.Dial(url, nil)
	if c != nil {
		t.Cleanup(func() { _ = c.Close() })
	}
	return c, resp, err
}

// readClose reads until the socket ends and returns the close frame the client got.
func readClose(t *testing.T, c *fws.Conn, within time.Duration) *fws.CloseError {
	t.Helper()
	_ = c.SetReadDeadline(time.Now().Add(within))
	for {
		if _, _, err := c.ReadMessage(); err != nil {
			var ce *fws.CloseError
			if !errors.As(err, &ce) {
				t.Fatalf("socket ended without a close frame: %v", err)
			}
			return ce
		}
	}
}

func waitClosed(t *testing.T, closed <-chan struct{}, what string) {
	t.Helper()
	select {
	case <-closed:
	case <-time.After(3 * time.Second):
		t.Fatalf("%s still open", what)
	}
}

func TestWS_NotUpgrade_426(t *testing.T) {
	app, _ := gateway(t, "http://127.0.0.1:1", time.Now().Add(time.Hour))
	req := httptest.NewRequest("GET", "/api/v1/ws", nil)
	req.Header.Set("Sec-WebSocket-Protocol", "prova.v1, bearer.good")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusUpgradeRequired {
		t.Fatalf("plain GET: %d, want 426", resp.StatusCode)
	}
}

func TestWS_NoBearerSubprotocol_401(t *testing.T) {
	_, url := gateway(t, "http://127.0.0.1:1", time.Now().Add(time.Hour))
	for name, protocols := range map[string][]string{
		"no subprotocol":    nil,
		"prova.v1 only":     {"prova.v1"},
		"empty bearer":      {"prova.v1", "bearer."},
		"bad token":         {"prova.v1", "bearer.bad"},
		"bearer is not one": {"prova.v1", "xbearer.good"},
	} {
		_, resp, err := dialWS(t, url, protocols...)
		if err == nil || resp == nil || resp.StatusCode != fiber.StatusUnauthorized {
			t.Errorf("%s: err %v resp %v, want a 401 handshake", name, err, resp)
		}
	}
	// An Authorization header does not stand in for the subprotocol.
	d := fws.Dialer{HandshakeTimeout: 3 * time.Second, Subprotocols: []string{"prova.v1"}}
	_, resp, err := d.Dial(url, http.Header{"Authorization": {"Bearer good"}})
	if err == nil || resp == nil || resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("header token: err %v resp %v, want a 401 handshake", err, resp)
	}
	body, _ := io.ReadAll(resp.Body)
	if !strings.Contains(string(body), `"UNAUTHORIZED"`) {
		t.Fatalf("401 body %s, want the envelope", body)
	}
}

func TestWS_Valid_SelectsProvaV1AndRelaysUpstreamText(t *testing.T) {
	base, _ := fakeNotif(t, func(c *websocket.Conn) {
		_ = c.WriteMessage(websocket.TextMessage, []byte("x"))
		holdOpen(make(chan struct{}, 1))(c)
	})
	_, url := gateway(t, base, time.Now().Add(time.Hour))

	c, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	if c.Subprotocol() != "prova.v1" {
		t.Fatalf("subprotocol %q, want prova.v1", c.Subprotocol())
	}
	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	mt, data, err := c.ReadMessage()
	if err != nil || mt != fws.TextMessage || string(data) != "x" {
		t.Fatalf("got %d %q %v, want text \"x\"", mt, data, err)
	}
}

func TestWS_UpstreamGetsSignedIdentityNeverToken(t *testing.T) {
	base, dials := fakeNotif(t, holdOpen(make(chan struct{}, 1)))
	_, url := gateway(t, base, time.Now().Add(time.Hour))

	if _, resp, err := dialWS(t, url, "prova.v1", "bearer.good"); err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	var h http.Header
	select {
	case h = <-dials:
	case <-time.After(3 * time.Second):
		t.Fatal("upstream never dialed")
	}
	for k, v := range signed {
		if got := h.Get(k); got != v {
			t.Errorf("upstream %s = %q, want %q", k, got, v)
		}
	}
	if a := h.Get("Authorization"); a != "" {
		t.Errorf("upstream got Authorization %q", a)
	}
	if p := h.Get("Sec-WebSocket-Protocol"); strings.Contains(p, "bearer.") {
		t.Errorf("upstream got the token in Sec-WebSocket-Protocol %q", p)
	}
}

func TestWS_TokenExpiry_Closes4001(t *testing.T) {
	closed := make(chan struct{}, 1)
	base, _ := fakeNotif(t, holdOpen(closed))
	exp := time.Now().Add(time.Second)
	_, url := gateway(t, base, exp)

	c, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	ce := readClose(t, c, 3*time.Second)
	if ce.Code != 4001 || ce.Text != "token_expired" {
		t.Fatalf("close %d %q, want 4001 token_expired", ce.Code, ce.Text)
	}
	if early := time.Until(exp); early > 50*time.Millisecond {
		t.Fatalf("closed %v before the token expired", early)
	}
	waitClosed(t, closed, "upstream")
}

// A client that ignores our close frame and keeps sending pongs must not hold the socket past the
// close grace.
func TestWS_PongsAfterClose_DroppedWithinGrace(t *testing.T) {
	base, _ := fakeNotif(t, holdOpen(make(chan struct{}, 1)))
	_, url := gateway(t, base, time.Now().Add(time.Second))

	c, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	c.SetCloseHandler(func(int, string) error { return nil }) // never answer the close
	if ce := readClose(t, c, 3*time.Second); ce.Code != 4001 {
		t.Fatalf("close %d %q, want 4001", ce.Code, ce.Text)
	}
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		tick := time.NewTicker(300 * time.Millisecond)
		defer tick.Stop()
		for {
			_ = c.WriteControl(fws.PongMessage, nil, time.Now().Add(time.Second))
			select {
			case <-stop:
				return
			case <-tick.C:
			}
		}
	}()

	raw := c.UnderlyingConn()
	_ = raw.SetReadDeadline(time.Now().Add(3 * time.Second))
	buf := make([]byte, 64)
	for {
		if _, err := raw.Read(buf); err != nil {
			var ne net.Error
			if errors.As(err, &ne) && ne.Timeout() {
				t.Fatal("gateway kept the socket open while the client sent pongs")
			}
			return // EOF or reset: the gateway dropped it
		}
	}
}

func TestWS_ConnectRateLimited_429(t *testing.T) {
	base, _ := fakeNotif(t, holdOpen(make(chan struct{}, 16)))
	_, url := gateway(t, base, time.Now().Add(time.Hour))

	for i := range 10 {
		if _, resp, err := dialWS(t, url, "prova.v1", "bearer.good"); err != nil {
			t.Fatalf("open %d: %v (resp %v)", i+1, err, resp)
		}
	}
	_, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err == nil || resp == nil || resp.StatusCode != fiber.StatusTooManyRequests {
		t.Fatalf("open 11: err %v resp %v, want a 429 handshake", err, resp)
	}
}

func TestWS_UpstreamDown_Closes1011(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	down := "http://" + ln.Addr().String()
	_ = ln.Close()
	_, url := gateway(t, down, time.Now().Add(time.Hour))

	c, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	if ce := readClose(t, c, 3*time.Second); ce.Code != fws.CloseInternalServerErr {
		t.Fatalf("close %d %q, want 1011", ce.Code, ce.Text)
	}
}

// Ruling: notification-service's own close (4008 for an 11th socket) reaches the browser as is.
func TestWS_UpstreamCloseCode_RelayedToClient(t *testing.T) {
	base, _ := fakeNotif(t, func(c *websocket.Conn) {
		_ = c.WriteControl(websocket.CloseMessage,
			websocket.FormatCloseMessage(4008, "too_many_connections"), time.Now().Add(time.Second))
		holdOpen(make(chan struct{}, 1))(c)
	})
	_, url := gateway(t, base, time.Now().Add(time.Hour))

	c, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	if ce := readClose(t, c, 3*time.Second); ce.Code != 4008 || ce.Text != "too_many_connections" {
		t.Fatalf("close %d %q, want 4008 too_many_connections", ce.Code, ce.Text)
	}
}

func TestWS_ClientFrameOver512Bytes_Closed(t *testing.T) {
	closed, forwarded := make(chan struct{}, 1), make(chan []byte, 4)
	base, _ := fakeNotif(t, func(c *websocket.Conn) {
		for {
			_, data, err := c.ReadMessage()
			if err != nil {
				closed <- struct{}{}
				return
			}
			forwarded <- data
		}
	})
	_, url := gateway(t, base, time.Now().Add(time.Hour))

	c, resp, err := dialWS(t, url, "prova.v1", "bearer.good")
	if err != nil {
		t.Fatalf("dial: %v (resp %v)", err, resp)
	}
	if err := c.WriteMessage(fws.TextMessage, []byte("hi")); err != nil { // dropped, not forwarded
		t.Fatal(err)
	}
	if err := c.WriteMessage(fws.TextMessage, make([]byte, 600)); err != nil {
		t.Fatal(err)
	}
	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	for {
		if _, _, err := c.ReadMessage(); err != nil {
			var ne net.Error
			if errors.As(err, &ne) && ne.Timeout() {
				t.Fatal("gateway kept the client socket open")
			}
			break
		}
	}
	waitClosed(t, closed, "upstream")
	select {
	case data := <-forwarded:
		t.Fatalf("client frame %q reached the upstream", data)
	default:
	}
}
