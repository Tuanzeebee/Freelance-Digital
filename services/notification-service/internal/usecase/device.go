package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/push"
)

// DeviceStore is notification.devices; *repository.Store satisfies it.
type DeviceStore interface {
	SaveDevice(ctx context.Context, account uuid.UUID, token, platform string) error
	DeleteDevice(ctx context.Context, account uuid.UUID, token string) error
	ForgetDevice(ctx context.Context, token string) error
	Devices(ctx context.Context, account uuid.UUID) ([]string, error)
}

// DeviceSender delivers one data message; *push.FCM satisfies it.
type DeviceSender interface {
	Send(ctx context.Context, device string, data map[string]string) error
}

// DeviceUsecase keeps phones' push tokens and sends stored notifications to them (ADR-046).
type DeviceUsecase struct {
	store  DeviceStore
	sender DeviceSender // nil: push off, tokens are still kept
}

// NewDeviceUsecase returns a DeviceUsecase; sender may be nil.
func NewDeviceUsecase(store DeviceStore, sender DeviceSender) *DeviceUsecase {
	return &DeviceUsecase{store: store, sender: sender}
}

func validToken(t string) bool {
	return len(t) >= 20 && len(t) <= 4096 && !strings.ContainsFunc(t, func(r rune) bool { return r <= ' ' || r > '~' })
}

// Register keeps token for account (moving it from any other account).
func (u *DeviceUsecase) Register(ctx context.Context, account uuid.UUID, token, platform string) error {
	if !validToken(token) || platform != "android" {
		return fmt.Errorf("usecase.RegisterDevice: %w", ErrValidation)
	}
	if err := u.store.SaveDevice(ctx, account, token, platform); err != nil {
		return fmt.Errorf("usecase.RegisterDevice: %w", err)
	}
	return nil
}

// Unregister drops the caller's token (sign-out).
func (u *DeviceUsecase) Unregister(ctx context.Context, account uuid.UUID, token string) error {
	if !validToken(token) {
		return fmt.Errorf("usecase.UnregisterDevice: %w", ErrValidation)
	}
	if err := u.store.DeleteDevice(ctx, account, token); err != nil {
		return fmt.Errorf("usecase.UnregisterDevice: %w", err)
	}
	return nil
}

// Send pushes n to every device of its recipient; dead tokens are forgotten, other failures only
// logged (the bell list is the record). Errors never carry the token.
func (u *DeviceUsecase) Send(ctx context.Context, n entity.Notification) {
	if u.sender == nil {
		return
	}
	tokens, err := u.store.Devices(ctx, n.RecipientID)
	if err != nil {
		log.Printf("push %s: devices: %v", n.ID, err)
		return
	}
	if len(tokens) == 0 {
		return
	}
	data, err := json.Marshal(n.Data)
	if err != nil {
		log.Printf("push %s: data: %v", n.ID, err)
		return
	}
	msg := map[string]string{"id": n.ID.String(), "kind": n.Kind, "data": string(data)}
	for _, t := range tokens {
		err := u.sender.Send(ctx, t, msg)
		switch {
		case errors.Is(err, push.ErrUnregistered):
			if err := u.store.ForgetDevice(ctx, t); err != nil {
				log.Printf("push %s: forget device: %v", n.ID, err)
			}
		case err != nil:
			log.Printf("push %s: %v", n.ID, err)
		}
	}
}

// Notify sends n in the background, bounded to 10 s, so FCM never holds up the caller.
func (u *DeviceUsecase) Notify(n entity.Notification) {
	if u.sender == nil {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		u.Send(ctx, n)
	}()
}
