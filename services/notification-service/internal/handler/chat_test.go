package handler

import (
	"context"
	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"net/http/httptest"
	"testing"
)

type chatDeniedStore struct{ usecase.ChatStore }

func (chatDeniedStore) ChatHistory(context.Context, uuid.UUID, uuid.UUID, int64) ([]entity.ChatMessage, error) {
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
