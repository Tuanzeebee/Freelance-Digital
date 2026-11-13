package handler

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/websocket"
)

type memDevices struct{ saved, deleted map[string]uuid.UUID }

func (m *memDevices) SaveDevice(_ context.Context, a uuid.UUID, t, _ string) error {
	m.saved[t] = a
	return nil
}
func (m *memDevices) DeleteDevice(_ context.Context, a uuid.UUID, t string) error {
	m.deleted[t] = a
	return nil
}
func (m *memDevices) ForgetDevice(context.Context, string) error            { return nil }
func (m *memDevices) Devices(context.Context, uuid.UUID) ([]string, error) { return nil, nil }

func TestHandler_Devices_RegisterAndDelete(t *testing.T) {
	devs := &memDevices{saved: map[string]uuid.UUID{}, deleted: map[string]uuid.UUID{}}
	app := fiber.New()
	New(usecase.NewNotificationUsecase(&memStore{}, nil), websocket.NewHub()).
		WithDevices(usecase.NewDeviceUsecase(devs, nil)).Register(app, goauth.InternalAuth(secret))
	me := uuid.New()
	token := strings.Repeat("a", 40)
	send := func(method, body string) int {
		req := httptest.NewRequest(method, "/api/v1/me/notifications/devices", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		for k, v := range signed(me) {
			req.Header[k] = v
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if s := send("PUT", `{"token":"`+token+`","platform":"android"}`); s != 200 || devs.saved[token] != me {
		t.Fatalf("register: status %d, saved %v", s, devs.saved)
	}
	if s := send("PUT", `{"token":"short","platform":"android"}`); s != 400 {
		t.Fatalf("short token: status %d", s)
	}
	if s := send("PUT", `{"token":"`+token+`","platform":"ios"}`); s != 400 {
		t.Fatalf("ios: status %d", s)
	}
	if s := send("DELETE", `{"token":"`+token+`"}`); s != 200 || devs.deleted[token] != me {
		t.Fatalf("delete: status %d", s)
	}
	if s, _ := do(t, app, "PUT", "/api/v1/me/notifications/devices", nil); s != 401 {
		t.Fatalf("unsigned: status %d", s)
	}
}
