package handler

import (
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// Role and input of the provider-command and demo-clock routes are checked
// before any DB access (ADR-038 D5/D6).
func TestProviderCommandsAndClock_NotAdminOrBadInput_Refused(t *testing.T) {
	app := fiber.New()
	(&Handler{Payouts: usecase.NewPayoutUsecase(nil, make([]byte, 32)), Dev: usecase.NewDevUsecase(nil), DevRoute: true}).
		Register(app, goauth.InternalAuth("hmac"))
	user, admin := signed(uuid.NewString(), "CLIENT", ""), signed(uuid.NewString(), "ADMIN", "")
	cmd := "/api/v1/admin/provider-commands/" + uuid.NewString()
	resolve := cmd + "/resolutions"
	good := `{"outcome":"succeeded","reason":"chuyen tay qua ngan hang","transfer_ref":"FT1"}`

	for _, tc := range []struct {
		method, path, body string
		hdr                map[string]string
		code               int
		errCode            string
	}{
		{"POST", resolve, good, nil, 401, ""},
		{"POST", resolve, good, user, 403, "FORBIDDEN"},
		{"POST", resolve, `{"outcome":"paid","reason":"chuyen tay qua ngan hang","transfer_ref":"FT1"}`, admin, 400, "VALIDATION_ERROR"},
		{"POST", resolve, `{"outcome":"failed","reason":"short","transfer_ref":"FT1"}`, admin, 400, "VALIDATION_ERROR"},
		{"POST", resolve, `{"outcome":"succeeded","reason":"chuyen tay qua ngan hang"}`, admin, 400, "VALIDATION_ERROR"},
		{"POST", cmd + "/resolution/approve", "", user, 403, "FORBIDDEN"},
		{"POST", cmd + "/resolution/lookup", "", user, 403, "FORBIDDEN"},
		{"POST", cmd + "/resolution/lookup", "", admin, 409, "PROVIDER_NOT_CONFIGURED"},
		{"GET", cmd + "/resolution", "", user, 403, "FORBIDDEN"},
		{"POST", resolve, `nope`, admin, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/admin/provider-commands/x/resolutions", good, admin, 404, "NOT_FOUND"},
		{"GET", "/api/v1/admin/provider-commands", "", user, 403, "FORBIDDEN"},
		{"GET", "/api/v1/admin/provider-commands?status=DONE", "", admin, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/dev/clock", `{"advance_seconds":60}`, user, 403, "FORBIDDEN"},
		{"POST", "/api/v1/dev/clock", `{"advance_seconds":0}`, admin, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/dev/clock", `{"advance_seconds":-3600}`, admin, 400, "VALIDATION_ERROR"},
		{"GET", "/api/v1/dev/clock", "", user, 403, "FORBIDDEN"},
	} {
		code, env := do(t, app, tc.method, tc.path, tc.body, tc.hdr)
		if code != tc.code || (tc.errCode != "" && errCode(env) != tc.errCode) {
			t.Fatalf("%s %s %s: %d %v, want %d %s", tc.method, tc.path, tc.body, code, env, tc.code, tc.errCode)
		}
	}
}
