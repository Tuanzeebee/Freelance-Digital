package goauth

import (
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

func clientHeaderApp(t *testing.T) *fiber.App {
	t.Helper()
	app := fiber.New()
	app.Get("/", InternalAuth("s3cret"), func(c *fiber.Ctx) error {
		id, _ := IdentityFromContext(c)
		return c.SendString(id.ClientID)
	})
	return app
}

func TestInternalAuth_ClientHeader_VerifiedAndExposed(t *testing.T) {
	app := clientHeaderApp(t)
	s := NewHeaderSigner("s3cret")
	id, ts := uuid.NewString(), time.Now()
	for _, tc := range []struct {
		name, client, sig string
		want              int
	}{
		{"valid", "dcr_abc", s.SignClient(id, "dcr_abc", ts), 200},
		{"tampered client", "dcr_evil", s.SignClient(id, "dcr_abc", ts), 401},
		{"missing signature", "dcr_abc", "", 401},
		{"amr mac reused", "dcr_abc", s.SignAMR(id, "dcr_abc", ts), 401},
		{"no client header", "", "", 200},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest("GET", "/", nil)
			req.Header.Set(HeaderUserID, id)
			req.Header.Set(HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
			req.Header.Set(HeaderInternalSignature, s.Sign(id, "", "", "", ts))
			if tc.client != "" {
				req.Header.Set(HeaderUserClient, tc.client)
			}
			if tc.sig != "" {
				req.Header.Set(HeaderUserClientSignature, tc.sig)
			}
			resp, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			if resp.StatusCode != tc.want {
				t.Fatalf("status %d, want %d", resp.StatusCode, tc.want)
			}
		})
	}
}

func TestStripIdentityHeaders_RemovesClientHeaders(t *testing.T) {
	app := fiber.New()
	app.Use(StripIdentityHeaders())
	app.Get("/", func(c *fiber.Ctx) error {
		return c.SendString(c.Get(HeaderUserClient) + c.Get(HeaderUserClientSignature))
	})
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set(HeaderUserClient, "dcr_x")
	req.Header.Set(HeaderUserClientSignature, "sig")
	resp, _ := app.Test(req)
	buf := make([]byte, 16)
	n, _ := resp.Body.Read(buf)
	if n != 0 {
		t.Fatalf("headers passed through: %q", buf[:n])
	}
}
