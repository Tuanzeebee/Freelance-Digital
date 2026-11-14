package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/push"
)

type fakeDevices struct {
	tokens    []string
	forgotten []string
}

func (f *fakeDevices) SaveDevice(context.Context, uuid.UUID, string, string) error { return nil }
func (f *fakeDevices) DeleteDevice(context.Context, uuid.UUID, string) error       { return nil }
func (f *fakeDevices) ForgetDevice(_ context.Context, t string) error {
	f.forgotten = append(f.forgotten, t)
	return nil
}
func (f *fakeDevices) Devices(context.Context, uuid.UUID) ([]string, error) { return f.tokens, nil }

type fakeSender struct {
	sent map[string]map[string]string
	dead string
}

func (f *fakeSender) Send(_ context.Context, d string, data map[string]string) error {
	if d == f.dead {
		return push.ErrUnregistered
	}
	f.sent[d] = data
	return nil
}

func TestDeviceUsecase_Send_DataMessageAndForgetsDeadTokens(t *testing.T) {
	store := &fakeDevices{tokens: []string{"live", "dead"}}
	sender := &fakeSender{sent: map[string]map[string]string{}, dead: "dead"}
	n := entity.Notification{ID: uuid.New(), RecipientID: uuid.New(), Kind: "chat.message", Data: map[string]any{"conversation_id": "c1", "sender_name": "Linh"}}
	NewDeviceUsecase(store, sender).Send(context.Background(), n)

	got := sender.sent["live"]
	if got["id"] != n.ID.String() || got["kind"] != "chat.message" {
		t.Fatalf("message = %v", got)
	}
	var data map[string]string
	if err := json.Unmarshal([]byte(got["data"]), &data); err != nil || data["sender_name"] != "Linh" {
		t.Fatalf("data = %q (%v)", got["data"], err)
	}
	if len(store.forgotten) != 1 || store.forgotten[0] != "dead" {
		t.Fatalf("forgotten = %v", store.forgotten)
	}
}

func TestDeviceUsecase_NoSender_SendsNothing(t *testing.T) {
	store := &fakeDevices{tokens: []string{"x"}}
	NewDeviceUsecase(store, nil).Send(context.Background(), entity.Notification{})
	if len(store.forgotten) != 0 {
		t.Fatal("touched the store")
	}
}

func TestDeviceUsecase_Register_RejectsBadInput(t *testing.T) {
	u := NewDeviceUsecase(&fakeDevices{}, nil)
	for _, tc := range []struct{ token, platform string }{
		{"short", "android"},
		{"aaaaaaaaaaaaaaaaaaaaaaaa bbb", "android"},
		{"aaaaaaaaaaaaaaaaaaaaaaaaaaaa", "ios"},
	} {
		if err := u.Register(context.Background(), uuid.New(), tc.token, tc.platform); !errors.Is(err, ErrValidation) {
			t.Fatalf("%q/%q: err = %v", tc.token, tc.platform, err)
		}
	}
}
