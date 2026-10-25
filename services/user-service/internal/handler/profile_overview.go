package handler

import (
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
)

func RegisterProfileOverview(api fiber.Router, auth fiber.Handler, uc *usecase.OverviewUsecase) {
	api.Get("/profiles/me/overview", auth, func(c *fiber.Ctx) error {
		who, err := identity(c)
		if who == nil {
			return err
		}
		out, err := uc.Get(c.Context(), who.AccountID, c.Query("cursor"))
		if err != nil {
			return mapProfileError(c, err)
		}
		return OK(c, out)
	})
}
