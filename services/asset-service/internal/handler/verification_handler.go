package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// verification is the per-check report of an asset (what was and was not checked).
func (h *AssetHandler) verification(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	v, err := h.Market.Verification(c.Context(), viewer(c), isModerator(c), id)
	if err != nil {
		return fail(c, "verification", err)
	}
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	return OK(c, v)
}

func isModerator(c *fiber.Ctx) bool {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return false
	}
	for _, r := range ident.Roles {
		if moderatorRoles[r] {
			return true
		}
	}
	return false
}
