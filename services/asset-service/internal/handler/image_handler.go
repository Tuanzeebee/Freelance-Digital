package handler

import (
	"context"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// imageIDs parses :id and :img, writing 400 on a bad one.
func imageIDs(c *fiber.Ctx) (assetID, imageID uuid.UUID, ok bool) {
	assetID, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return uuid.Nil, uuid.Nil, false
	}
	imageID, err = uuid.Parse(c.Params("img"))
	return assetID, imageID, err == nil
}

func (h *AssetHandler) startImage(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if err != nil {
		return err
	}
	up, err := h.Images.Start(c.Context(), ident.AccountID, id)
	if err != nil {
		return fail(c, "start image", err)
	}
	return success(c, fiber.StatusCreated, up)
}

// imageEdit wraps one owner image operation (complete, cover, remove) and
// answers with the asset.
func (h *AssetHandler) imageEdit(op string, run func(ctx context.Context, owner, assetID, imageID uuid.UUID) (*entity.Asset, error)) fiber.Handler {
	return func(c *fiber.Ctx) error {
		ident, err := seller(c)
		if ident == nil {
			return err
		}
		assetID, imageID, ok := imageIDs(c)
		if !ok {
			return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset and image ids must be UUIDs")
		}
		a, err := run(c.Context(), ident.AccountID, assetID, imageID)
		if err != nil {
			return fail(c, op, err)
		}
		return OK(c, a)
	}
}

// imageContent serves the bytes of an approved image (the one route that is
// not a JSON envelope, like download). The ids are unguessable and appear only
// in JSON that already passed access checks; a removed asset's images 404 at
// once and fall out of shared caches within max-age (ADR-035 D6).
func (h *AssetHandler) imageContent(c *fiber.Ctx) error {
	assetID, imageID, ok := imageIDs(c)
	if !ok {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "image not found")
	}
	data, err := h.Images.Bytes(c.Context(), assetID, imageID, c.Params("size"))
	if err != nil {
		return fail(c, "image content", err)
	}
	c.Set(fiber.HeaderContentType, "image/jpeg")
	c.Set(fiber.HeaderCacheControl, "public, max-age=3600")
	c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
	c.Set(fiber.HeaderContentSecurityPolicy, "default-src 'none'")
	return c.Send(data)
}
