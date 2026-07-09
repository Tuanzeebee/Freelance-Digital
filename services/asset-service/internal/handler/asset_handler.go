package handler

import (
	"errors"
	"io"
	"log"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// AssetHandler serves the Pha 0 endpoints: upload (202 async) + get by id.
type AssetHandler struct {
	uploads *usecase.UploadUsecase
	assets  repository.AssetRepository
}

// NewAssetHandler constructs an AssetHandler.
func NewAssetHandler(uploads *usecase.UploadUsecase, assets repository.AssetRepository) *AssetHandler {
	return &AssetHandler{uploads: uploads, assets: assets}
}

// Register attaches routes under /api/v1/assets.
func (h *AssetHandler) Register(app *fiber.App) {
	api := app.Group("/api/v1/assets")
	api.Post("/upload", h.upload)
	api.Get("/:id", h.get)
}

// ownerID reads the account forwarded by the API gateway after JWT
// verification (X-User-ID header — see api-gateway middleware.JWT). The
// gateway is the sole ingress in this deployment.
func ownerID(c *fiber.Ctx) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Get("X-User-ID"))
	if err != nil || id == uuid.Nil {
		return uuid.Nil, false
	}
	return id, true
}

func (h *AssetHandler) upload(c *fiber.Ctx) error {
	owner, ok := ownerID(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing or invalid X-User-ID")
	}

	fh, err := c.FormFile("file")
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "MISSING_FILE", "multipart field 'file' is required")
	}
	f, err := fh.Open()
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "UNREADABLE_FILE", "cannot open uploaded file")
	}
	defer f.Close()
	data, err := io.ReadAll(f)
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "UNREADABLE_FILE", "cannot read uploaded file")
	}

	out, err := h.uploads.Upload(c.Context(), usecase.UploadInput{
		OwnerID: owner,
		Title:   c.FormValue("title"),
		Data:    data,
	})
	if err != nil {
		var dup *usecase.DuplicateError
		switch {
		case errors.As(err, &dup):
			return FailWithDetails(c, fiber.StatusConflict, "ASSET_ALREADY_EXISTS",
				"identical content is already registered by another account",
				fiber.Map{
					"existing_asset_id": dup.ExistingAssetID,
					"registered_at":     dup.RegisteredAt.Format(time.RFC3339),
				})
		case errors.Is(err, usecase.ErrInvalidZip):
			return Fail(c, fiber.StatusBadRequest, "INVALID_BUNDLE", err.Error())
		default:
			log.Printf("upload: %v", err)
			return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "upload failed")
		}
	}

	if out.Duplicate {
		// Idempotent self re-upload: nothing new was created.
		return OK(c, out.Asset)
	}
	return Accepted(c, out.Asset)
}

func (h *AssetHandler) get(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset id must be a UUID")
	}
	asset, err := h.assets.GetByID(c.Context(), id)
	if errors.Is(err, repository.ErrNotFound) {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "asset not found")
	}
	if err != nil {
		log.Printf("get asset: %v", err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "lookup failed")
	}
	return OK(c, asset)
}
