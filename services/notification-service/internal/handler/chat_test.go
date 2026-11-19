package handler

import (
	"context"
	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
)

type chatDeniedStore struct{ usecase.ChatStore }

func (chatDeniedStore) ChatHistory(context.Context, uuid.UUID, uuid.UUID, int64, *entity.ChatContextRef) ([]entity.ChatMessage, error) {
	return nil, repository.ErrNotFound
}
func (chatDeniedStore) ChatConversation(context.Context, uuid.UUID, uuid.UUID) (*entity.Conversation, error) {
	return nil, repository.ErrNotFound
}
func TestChatHandler_InvalidIDCursorAndOutsider_Status(t *testing.T) {
	app := fiber.New()
	auth := func(c *fiber.Ctx) error { c.Locals(goauth.LocalAccountID, uuid.New()); return c.Next() }
	RegisterChat(app, auth, usecase.NewChatUsecase(chatDeniedStore{}, nil))
	id := uuid.NewString()
	for _, tc := range []struct {
		path   string
		status int
	}{{"/api/v1/chat/conversations/bad/messages", 400}, {"/api/v1/chat/conversations/" + id + "/messages?before=bad", 400}, {"/api/v1/chat/conversations/" + id + "/messages", 404}, {"/api/v1/chat/conversations/" + id, 404}, {"/api/v1/chat/conversations/bad", 400}} {
		res, err := app.Test(httptest.NewRequest("GET", tc.path, nil))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != tc.status {
			t.Fatalf("%s: got %d want %d", tc.path, res.StatusCode, tc.status)
		}
	}
}
func TestChatHandler_NoIdentity_Unauthorized(t *testing.T) {
	app := fiber.New()
	RegisterChat(app, func(c *fiber.Ctx) error { return c.Next() }, usecase.NewChatUsecase(chatDeniedStore{}, nil))
	res, err := app.Test(httptest.NewRequest("GET", "/api/v1/chat/conversations", nil))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 401 {
		t.Fatal(res.StatusCode)
	}
}

type chatMemberStore struct{ usecase.ChatStore }

func (chatMemberStore) ChatBlocked(context.Context, uuid.UUID, uuid.UUID) (bool, error) {
	return false, nil
}

type chatBlockedStore struct{ chatMemberStore }

func (chatBlockedStore) ChatBlocked(context.Context, uuid.UUID, uuid.UUID) (bool, error) {
	return true, nil
}

func TestChatHandler_Blocked_Returns403(t *testing.T) {
	app := fiber.New()
	auth := func(c *fiber.Ctx) error { c.Locals(goauth.LocalAccountID, uuid.New()); return c.Next() }
	RegisterChat(app, auth, usecase.NewChatUsecase(chatBlockedStore{}, nil))
	res, err := app.Test(httptest.NewRequest("POST", "/api/v1/chat/conversations/"+uuid.NewString()+"/typing", nil))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != 403 || !strings.Contains(string(body), "CHAT_BLOCKED") {
		t.Fatalf("status=%d body=%s", res.StatusCode, body)
	}
}

func TestChatHandler_BlockRoutes_InvalidID_Returns400(t *testing.T) {
	app := fiber.New()
	auth := func(c *fiber.Ctx) error { c.Locals(goauth.LocalAccountID, uuid.New()); return c.Next() }
	RegisterChat(app, auth, usecase.NewChatUsecase(chatMemberStore{}, nil))
	for _, method := range []string{"PUT", "DELETE"} {
		res, err := app.Test(httptest.NewRequest(method, "/api/v1/chat/blocks/bad", nil))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 400 {
			t.Fatalf("%s: %d", method, res.StatusCode)
		}
	}
}

func (chatMemberStore) ChatPeer(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error) {
	return uuid.New(), nil
}
func (chatMemberStore) ArchiveChat(context.Context, uuid.UUID, uuid.UUID, bool) error { return nil }
func (chatMemberStore) ChatContexts(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, *entity.ChatContextRef) ([]entity.ChatContext, error) {
	return []entity.ChatContext{}, nil
}

func TestChatHandler_NewRoutes_Status(t *testing.T) {
	app := fiber.New()
	auth := func(c *fiber.Ctx) error { c.Locals(goauth.LocalAccountID, uuid.New()); return c.Next() }
	RegisterChat(app, auth, usecase.NewChatUsecase(chatMemberStore{}, nil))
	base := "/api/v1/chat/conversations/" + uuid.NewString()
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"POST", base + "/archive", `{}`, 400},
		{"POST", base + "/archive", `{"archived":true}`, 200},
		{"POST", base + "/typing", ``, 202},
		{"GET", base + "/contexts", ``, 200},
		{"GET", base + "/messages?context_kind=asset&context_id=bad", ``, 400},
		{"POST", "/api/v1/chat/conversations", `{"context":{"kind":"bad","id":"` + uuid.NewString() + `"}}`, 400},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Content-Type", "application/json")
		res, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != tc.status {
			t.Fatalf("%s %s: got %d want %d", tc.method, tc.path, res.StatusCode, tc.status)
		}
	}
}
