package proxy

import (
	"errors"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	fws "github.com/fasthttp/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/websocket/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// The browser's notification socket (spec §4, D7, D8). Never log Sec-WebSocket-Protocol: it
// carries the access token.
const (
	wsPingEvery       = 30 * time.Second // D8
	wsPongWait        = 2 * wsPingEvery  // a client that answers no ping in this long is gone
	wsWriteWait       = 5 * time.Second
	wsCloseGrace      = time.Second // how long the client gets to answer our close frame
	wsReadLimit       = 512         // D8: the browser sends nothing; a bigger frame closes the socket
	closeTokenExpired = 4001
	localIdentity     = "proxy.identity"
)

// identityHeaders are the only headers the upstream dial carries: the identity RequireAuth
// signed, never the token (D7).
var identityHeaders = []string{
	goauth.HeaderUserID, goauth.HeaderUsername, goauth.HeaderUserRoles, goauth.HeaderUserWallet,
	goauth.HeaderInternalTimestamp, goauth.HeaderInternalSignature, goauth.HeaderUserAMR, goauth.HeaderUserAMRSignature,
}

var wsDialer = fws.Dialer{HandshakeTimeout: 5 * time.Second}

// wsBearer turns the "bearer.<jwt>" entry of Sec-WebSocket-Protocol into an Authorization header
// so RequireAuth verifies it like any other request (a browser cannot set headers on a WebSocket).
func wsBearer(c *fiber.Ctx) error {
	if !websocket.IsWebSocketUpgrade(c) {
		return fail(c, fiber.StatusUpgradeRequired, "UPGRADE_REQUIRED", "websocket upgrade required")
	}
	for _, p := range strings.Split(c.Get(fiber.HeaderSecWebSocketProtocol), ",") {
		if tok, ok := strings.CutPrefix(strings.TrimSpace(p), "bearer."); ok && tok != "" {
			c.Request().Header.Set(fiber.HeaderAuthorization, "Bearer "+tok)
			return c.Next()
		}
	}
	return fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing bearer subprotocol")
}

// wsProxy upgrades the browser, answering subprotocol prova.v1 only, and pipes upstream
// (notification-service's /ws) down to it.
func wsProxy(upstream string) fiber.Handler {
	upgrade := websocket.New(func(c *websocket.Conn) {
		hdr, _ := c.Locals(localIdentity).(http.Header)
		expires := time.Now() // no expiry on hand: fail closed
		if claims, ok := c.Locals(goauth.LocalClaims).(*goauth.AccessClaims); ok && claims.ExpiresAt != nil {
			expires = claims.ExpiresAt.Time
		}
		pipe(c.Conn, upstream, hdr, expires) // the raw conn: gofiber pools the wrapper once this returns
	}, websocket.Config{Subprotocols: []string{"prova.v1"}})

	return func(c *fiber.Ctx) error {
		hdr := http.Header{} // read now: the socket handler runs after the upgrade
		for _, h := range identityHeaders {
			if v := c.Get(h); v != "" {
				hdr.Set(h, v)
			}
		}
		c.Locals(localIdentity, hdr)
		return upgrade(c)
	}
}

type closeReason struct {
	code int
	text string
}

// pipe relays upstream text frames to client and drops whatever client sends. The first of these
// ends both sockets: either side closing (upstream's close code is relayed), the token expiring
// (4001), the client missing pings, the upstream dial failing (1011). It returns only after both
// reader goroutines have.
func pipe(client *fws.Conn, upstream string, hdr http.Header, expires time.Time) {
	up, _, err := wsDialer.Dial(upstream, hdr)
	if err != nil {
		log.Printf("proxy.pipe: dial notification-service: %v", err)
		_ = client.WriteControl(fws.CloseMessage,
			fws.FormatCloseMessage(fws.CloseInternalServerErr, "upstream_unavailable"), time.Now().Add(wsWriteWait))
		return
	}

	done := make(chan closeReason, 2) // one send per reader
	var wg sync.WaitGroup
	wg.Add(2)
	go func() { // upstream → client
		defer wg.Done()
		for {
			mt, data, err := up.ReadMessage()
			if err != nil {
				done <- relayed(err)
				return
			}
			if mt != fws.TextMessage {
				continue
			}
			_ = client.SetWriteDeadline(time.Now().Add(wsWriteWait))
			if err := client.WriteMessage(mt, data); err != nil {
				done <- closeReason{fws.CloseGoingAway, ""}
				return
			}
		}
	}()
	client.SetReadLimit(wsReadLimit) // over it, the library sends 1009 and ReadMessage fails
	_ = client.SetReadDeadline(time.Now().Add(wsPongWait))
	// mu orders pong extensions against the close grace: once closing, no pong moves the deadline.
	var mu sync.Mutex
	closing := false
	client.SetPongHandler(func(string) error {
		mu.Lock()
		defer mu.Unlock()
		if closing {
			return nil
		}
		return client.SetReadDeadline(time.Now().Add(wsPongWait))
	})
	go func() { // client → nowhere: reading only handles pongs and notices the close
		defer wg.Done()
		for {
			if _, _, err := client.ReadMessage(); err != nil {
				done <- closeReason{fws.CloseNormalClosure, ""}
				return
			}
		}
	}()

	ping := time.NewTicker(wsPingEvery)
	defer ping.Stop()
	expiry := time.NewTimer(time.Until(expires))
	defer expiry.Stop()
	var why closeReason
wait:
	for {
		select {
		case <-ping.C:
			if err := client.WriteControl(fws.PingMessage, nil, time.Now().Add(wsWriteWait)); err != nil {
				why = closeReason{fws.CloseGoingAway, ""}
				break wait
			}
		case <-expiry.C:
			why = closeReason{closeTokenExpired, "token_expired"}
			break wait
		case why = <-done:
			break wait
		}
	}

	_ = up.WriteControl(fws.CloseMessage, fws.FormatCloseMessage(fws.CloseNormalClosure, ""), time.Now().Add(wsWriteWait))
	_ = up.Close()
	// A no-op when a close already went out (the library answers the client's close, and sends
	// 1009 for a big frame).
	_ = client.WriteControl(fws.CloseMessage, fws.FormatCloseMessage(why.code, why.text), time.Now().Add(wsWriteWait))
	// The client's reader ends on its close answer or this deadline. Not client.Close(): fasthttp
	// closes a hijacked conn only after this handler returns.
	mu.Lock()
	closing = true
	_ = client.SetReadDeadline(time.Now().Add(wsCloseGrace))
	mu.Unlock()
	wg.Wait()
}

// relayed is the close to pass on for an upstream read error: upstream's own close frame, or 1011
// when it vanished without one.
func relayed(err error) closeReason {
	var ce *fws.CloseError
	if errors.As(err, &ce) && ce.Code != fws.CloseAbnormalClosure {
		return closeReason{ce.Code, ce.Text}
	}
	return closeReason{fws.CloseInternalServerErr, ""}
}
