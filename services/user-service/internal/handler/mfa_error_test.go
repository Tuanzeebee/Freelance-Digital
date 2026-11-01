package handler

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

func TestMapSecondFactorError_WrongCode_IsNotASessionFailure(t *testing.T) {
	cases := map[string]struct {
		err  error
		want int
	}{
		"wrong code":  {fmt.Errorf("uc: %w", usecase.ErrMFACodeInvalid), http.StatusBadRequest},
		"locked":      {fmt.Errorf("uc: %w", usecase.ErrAccountLocked), http.StatusLocked},
		"not enabled": {usecase.ErrTOTPNotSetup, http.StatusBadRequest},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			app := fiber.New()
			app.Get("/", func(c *fiber.Ctx) error { return mapSecondFactorError(c, tc.err) })
			res, err := app.Test(httptest.NewRequest(http.MethodGet, "/", nil))
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != tc.want {
				t.Fatalf("want %d; got %d", tc.want, res.StatusCode)
			}
		})
	}
}
