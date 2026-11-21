package goauth

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestVerifyConfirmation_Cases(t *testing.T) {
	secret := []byte("s3cret")
	q, a := uuid.New(), uuid.New()
	now := time.Unix(1_800_000_000, 0)
	good := SignConfirmation(secret, q, a, now)
	if err := VerifyConfirmation(secret, good, q, a, now.Add(30*time.Second)); err != nil {
		t.Fatalf("valid: %v", err)
	}
	unix, mac, _ := strings.Cut(good, ".")
	for name, tc := range map[string]struct {
		header string
		q, a   uuid.UUID
		at     time.Time
		secret []byte
	}{
		"older than 60s":  {good, q, a, now.Add(61 * time.Second), secret},
		"from the future": {good, q, a, now.Add(-61 * time.Second), secret},
		"other quote":     {good, uuid.New(), a, now, secret},
		"other account":   {good, q, uuid.New(), now, secret},
		"other secret":    {good, q, a, now, []byte("other")},
		"empty secret":    {good, q, a, now, nil},
		"malformed":       {"garbage", q, a, now, secret},
		"no mac":          {unix + ".", q, a, now, secret},
		"timestamp moved": {"1800000001." + mac, q, a, now, secret},
		"empty":           {"", q, a, now, secret},
	} {
		t.Run(name, func(t *testing.T) {
			if err := VerifyConfirmation(tc.secret, tc.header, tc.q, tc.a, tc.at); !errors.Is(err, ErrMCPConfirmation) {
				t.Fatalf("err %v", err)
			}
		})
	}
}
