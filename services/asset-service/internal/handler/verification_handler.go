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

// receipts lists an asset's signed evidence receipts with their chain and anchoring proofs (PE-1).
func (h *AssetHandler) receipts(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	r, err := h.Market.Receipts(c.Context(), viewer(c), isModerator(c), id)
	if err != nil {
		return fail(c, "receipts", err)
	}
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	return OK(c, r)
}

// receiptKeys publishes the Ed25519 keys receipts are signed with, rotated-out ones included.
func (h *AssetHandler) receiptKeys(c *fiber.Ctx) error {
	return OK(c, fiber.Map{"keys": h.Market.ReceiptKeys()})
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
