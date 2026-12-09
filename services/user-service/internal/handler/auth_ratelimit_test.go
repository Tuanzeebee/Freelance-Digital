package handler

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
)

type countingLimiter struct{ hits map[string]int }

func (l *countingLimiter) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, time.Duration, error) {
	l.hits[key]++
	return l.hits[key] <= limit, 0, nil
}

// Case variants of one email address must share one per-email budget, as the account lookup
// is case-insensitive; otherwise Victim@x.com, VICTIM@x.com, … each get a fresh login budget.
func TestAllowKey_EmailCaseVariantsShareBudget(t *testing.T) {
	l := &countingLimiter{hits: map[string]int{}}
	h := &AuthHandler{limiter: l}
	app := fiber.New()
	allowed := 0
	app.Get("/", func(c *fiber.Ctx) error {
		for _, e := range []string{"victim@x.com", "Victim@x.com", "VICTIM@X.COM", " victim@x.com "} {
			if h.allowKey(c, "login:email:"+e, 2, time.Minute) {
				allowed++
			}
		}
		return nil
	})
	if _, err := app.Test(httptest.NewRequest("GET", "/", nil)); err != nil {
		t.Fatal(err)
	}
	if allowed != 2 || len(l.hits) != 1 {
		t.Fatalf("allowed %d keys %v", allowed, l.hits)
	}
}
