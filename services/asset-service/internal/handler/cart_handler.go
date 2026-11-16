package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// Marketplace cart (ADR-047): any signed-in account may keep one.

func (h *AssetHandler) cartList(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	items, err := h.Cart.List(c.Context(), ident.AccountID)
	if err != nil {
		return fail(c, "list cart", err)
	}
	c.Set(fiber.HeaderCacheControl, "no-store")
	return OK(c, fiber.Map{"items": items})
}

func (h *AssetHandler) cartAdd(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	var req struct {
		AssetID string `json:"asset_id"`
		License string `json:"license"` // optional: "" = the cheapest license (ADR-050)
	}
	_ = c.BodyParser(&req) // a bad body leaves AssetID empty: rejected below
	id, err := uuid.Parse(req.AssetID)
	if err != nil {
		return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "asset_id must be a UUID", fiber.Map{"field": "asset_id"})
	}
	added, err := h.Cart.Add(c.Context(), ident.AccountID, id, req.License)
	if err != nil {
		return fail(c, "add to cart", err)
	}
	items, err := h.Cart.List(c.Context(), ident.AccountID)
	if err != nil {
		return fail(c, "add to cart", err)
	}
	status := fiber.StatusOK
	if added {
		status = fiber.StatusCreated
	}
	return success(c, status, fiber.Map{"item_count": len(items)})
}

func (h *AssetHandler) cartRemove(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	if err := h.Cart.Remove(c.Context(), ident.AccountID, id); err != nil {
		return fail(c, "remove from cart", err)
	}
	return OK(c, fiber.Map{})
}

func (h *AssetHandler) cartClear(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	if err := h.Cart.Clear(c.Context(), ident.AccountID); err != nil {
		return fail(c, "clear cart", err)
	}
	return OK(c, fiber.Map{})
}
