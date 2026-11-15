package handler

import (
	"bufio"
	"log"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// clientIP is the client address as stamped by the gateway.
func clientIP(c *fiber.Ctx) string {
	if xff := c.Get(fiber.HeaderXForwardedFor); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	return c.IP()
}

func (h *AssetHandler) ownership(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	o, err := h.Commerce.Ownership(c.Context(), viewer(c), id)
	if err != nil {
		return fail(c, "ownership", err)
	}
	return OK(c, o)
}

func (h *AssetHandler) issueDownload(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok { // buyers may be plain CLIENT accounts: any signed-in account
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	link, err := h.Commerce.IssueDownload(c.Context(), ident.AccountID, id)
	if err != nil {
		return fail(c, "issue download", err)
	}
	c.Set(fiber.HeaderCacheControl, "no-store")
	return OK(c, link)
}

func (h *AssetHandler) download(c *fiber.Ctx) error {
	dl, err := h.Commerce.OpenDownload(c.Context(), c.Params("token"), clientIP(c))
	if err != nil {
		return fail(c, "download", err)
	}
	c.Set(fiber.HeaderContentType, "application/zip")
	c.Set(fiber.HeaderContentDisposition, `attachment; filename="`+dl.Filename+`"`)
	c.Set(fiber.HeaderCacheControl, "no-store")
	c.Set("X-Content-Type-Options", "nosniff")
	c.Context().SetBodyStreamWriter(func(w *bufio.Writer) {
		// Chunks are authenticated one by one; a failure mid-stream truncates
		// the body, which the client sees as a broken download.
		if err := dl.Write(w); err != nil {
			log.Printf("download stream: %v", err)
		}
		_ = w.Flush()
	})
	return nil
}

func (h *AssetHandler) track(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	var req struct {
		Event string `json:"event"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be a JSON object")
	}
	if err := h.Commerce.Track(c.Context(), viewer(c), clientKey(c), id, req.Event); err != nil {
		return fail(c, "track", err)
	}
	return c.SendStatus(fiber.StatusNoContent)
}

func (h *AssetHandler) analytics(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	var assetID *uuid.UUID
	if v := c.Query("asset_id"); v != "" {
		id, err := uuid.Parse(v)
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset_id must be a UUID")
		}
		assetID = &id
	}
	rows, err := h.Commerce.Analytics(c.Context(), ident.AccountID, c.Query("from"), c.Query("to"), assetID)
	if err != nil {
		return fail(c, "analytics", err)
	}
	return OK(c, rows)
}

var moderatorRoles = map[string]bool{"MODERATOR": true, "ADMIN": true}

func moderator(c *fiber.Ctx) (*goauth.Identity, error) {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return nil, Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	for _, r := range ident.Roles {
		if moderatorRoles[r] {
			return ident, nil
		}
	}
	return nil, Fail(c, fiber.StatusForbidden, "FORBIDDEN", "moderator or admin role required")
}

func (h *AssetHandler) moderationQueue(c *fiber.Ctx) error {
	if ident, err := moderator(c); ident == nil {
		return err
	}
	items, err := h.Moderation.Queue(c.Context())
	if err != nil {
		return fail(c, "moderation queue", err)
	}
	return OK(c, items)
}

func (h *AssetHandler) moderationDecision(c *fiber.Ctx) error {
	ident, err := moderator(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	var req struct {
		Decision string `json:"decision"`
		Reason   string `json:"reason"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be a JSON object")
	}
	a, err := h.Moderation.Decide(c.Context(), ident.AccountID, id, req.Decision, req.Reason)
	if err != nil {
		return fail(c, "moderation decision", err)
	}
	return OK(c, a)
}

// limit is GET /me/assets/limit: listed count and plan limit.
func (h *AssetHandler) limit(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	st, err := h.Limits.Status(c.Context(), ident.AccountID)
	if err != nil {
		return fail(c, "plan limit", err)
	}
	return OK(c, st)
}
