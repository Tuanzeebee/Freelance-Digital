// Package handler serves notification-service's REST API and websocket. The caller's identity comes
// only from the gateway-signed X-User-* headers (goauth.InternalAuth); there is no other way in.
package handler

import (
	"errors"
	"log"
	"strconv"
	"sync"
	"time"

	"github.com/gofiber/fiber/v2"
	fiberws "github.com/gofiber/websocket/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/websocket"
)

const (
	// closeTooManyConnections is sent to the socket that would exceed websocket.MaxConnsPerUser.
	closeTooManyConnections = 4008
	// writeTimeout bounds one write, so a stalled socket cannot hold up the fan-out for everyone.
	writeTimeout = 10 * time.Second
	// readLimit caps a client frame; the client never sends, and a bigger frame closes with 1009.
	readLimit = 512
)

// Handler maps HTTP and websocket requests onto the notification usecase and the hub.
type Handler struct {
	uc       *usecase.NotificationUsecase
	hub      *websocket.Hub
	presence *usecase.PresenceUsecase
	devices  *usecase.DeviceUsecase
}

// New returns a Handler.
func New(uc *usecase.NotificationUsecase, hub *websocket.Hub) *Handler {
	return &Handler{uc: uc, hub: hub}
}
func (h *Handler) WithPresence(p *usecase.PresenceUsecase) *Handler { h.presence = p; return h }
func (h *Handler) WithDevices(d *usecase.DeviceUsecase) *Handler     { h.devices = d; return h }

// Register attaches the routes. requireIdentity is goauth.InternalAuth; on /ws it runs before the
// upgrade, so an unsigned request gets 401 and is never upgraded.
func (h *Handler) Register(app *fiber.App, requireIdentity fiber.Handler) {
	api := app.Group("/api/v1")
	api.Get("/me/notifications", requireIdentity, identified, h.list)
	api.Post("/me/notifications/read-all", requireIdentity, identified, h.readAll) // before :id
	api.Post("/me/notifications/:id/read", requireIdentity, identified, h.markRead)
	if h.devices != nil {
		// phones' push tokens (ADR-046)
		api.Put("/me/notifications/devices", requireIdentity, identified, h.saveDevice)
		api.Delete("/me/notifications/devices", requireIdentity, identified, h.deleteDevice)
	}
	// Exactly /ws: /ws/<anything> is 404. websocket.New answers a non-upgrade request with 426.
	app.Get("/ws", requireIdentity, identified, fiberws.New(h.ws))
}

// identified fails closed: a request that got past requireIdentity without an account id is 401,
// never served as uuid.Nil.
func identified(c *fiber.Ctx) error {
	if _, ok := c.Locals(goauth.LocalAccountID).(uuid.UUID); !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing identity")
	}
	return c.Next()
}

// account is the caller verified by InternalAuth; identified has made sure there is one.
func account(c *fiber.Ctx) uuid.UUID {
	id, _ := c.Locals(goauth.LocalAccountID).(uuid.UUID)
	return id
}

func (h *Handler) list(c *fiber.Ctx) error {
	limit := 0 // the usecase's default
	if s := c.Query("limit"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "limit must be a positive integer")
		}
		limit = n
	}
	page, err := h.uc.List(c.UserContext(), account(c), c.Query("cursor"), limit)
	if err != nil {
		return fail(c, "handler.list", err)
	}
	return OK(c, page)
}

func (h *Handler) readAll(c *fiber.Ctx) error {
	n, err := h.uc.MarkAllRead(c.UserContext(), account(c))
	if err != nil {
		return fail(c, "handler.readAll", err)
	}
	return OK(c, fiber.Map{"updated": n})
}

func (h *Handler) markRead(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid notification id")
	}
	n, err := h.uc.MarkRead(c.UserContext(), account(c), id)
	if err != nil {
		return fail(c, "handler.markRead", err)
	}
	return OK(c, n)
}

type deviceBody struct {
	Token    string `json:"token"`
	Platform string `json:"platform"`
}

func (h *Handler) saveDevice(c *fiber.Ctx) error {
	var b deviceBody
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid device")
	}
	if err := h.devices.Register(c.UserContext(), account(c), b.Token, b.Platform); err != nil {
		return deviceFail(c, "handler.saveDevice", err)
	}
	return OK(c, fiber.Map{"registered": true})
}

func (h *Handler) deleteDevice(c *fiber.Ctx) error {
	var b deviceBody
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid device")
	}
	if err := h.devices.Unregister(c.UserContext(), account(c), b.Token); err != nil {
		return deviceFail(c, "handler.deleteDevice", err)
	}
	return OK(c, fiber.Map{"registered": false})
}

func deviceFail(c *fiber.Ctx, op string, err error) error {
	if errors.Is(err, usecase.ErrValidation) {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid device token or platform")
	}
	log.Printf("%s: %v", op, err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL_ERROR", "internal error")
}

// fail maps usecase errors onto the envelope; anything unexpected is logged and answered 500.
func fail(c *fiber.Ctx, op string, err error) error {
	switch {
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid limit or cursor")
	case errors.Is(err, usecase.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "notification not found")
	default:
		log.Printf("%s: %v", op, err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL_ERROR", "internal error")
	}
}

// ws registers the socket with the hub and holds it open. The client never sends; reading only
// notices the close.
func (h *Handler) ws(conn *fiberws.Conn) {
	id, ok := conn.Locals(goauth.LocalAccountID).(uuid.UUID) // copied from the request by websocket.New
	if !ok {
		return // identified checked the request; fail closed all the same: returning closes the socket
	}
	conn.SetReadLimit(readLimit)
	user := id.String()
	c := deadlineConn{conn}
	if err := h.hub.Register(user, c); err != nil {
		_ = conn.WriteControl(fiberws.CloseMessage,
			fiberws.FormatCloseMessage(closeTooManyConnections, "too_many_connections"), time.Now().Add(time.Second))
		return
	}
	defer h.hub.Unregister(user, c)
	if h.presence != nil {
		connection := uuid.NewString()
		h.presence.Change(id, connection, false)
		defer h.presence.Change(id, connection, true)
		// The gateway answers control pings and closes upstream when its browser
		// heartbeat expires. Only confirmed pongs renew this Redis socket lease.
		_ = conn.SetReadDeadline(time.Now().Add(90 * time.Second))
		conn.SetPongHandler(func(string) error {
			h.presence.Change(id, connection, false)
			return conn.SetReadDeadline(time.Now().Add(90 * time.Second))
		})
		stop := make(chan struct{})
		var wg sync.WaitGroup
		wg.Add(1)
		go func() {
			defer wg.Done()
			ticker := time.NewTicker(30 * time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-stop:
					return
				case <-ticker.C:
					if err := conn.WriteControl(fiberws.PingMessage, nil, time.Now().Add(writeTimeout)); err != nil {
						_ = conn.SetReadDeadline(time.Now())
						return
					}
				}
			}
		}()
		defer func() { close(stop); wg.Wait() }()
	}
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			return
		}
	}
}

// deadlineConn gives every hub write a deadline.
type deadlineConn struct{ *fiberws.Conn }

func (c deadlineConn) WriteMessage(messageType int, data []byte) error {
	_ = c.SetWriteDeadline(time.Now().Add(writeTimeout))
	return c.Conn.WriteMessage(messageType, data)
}
