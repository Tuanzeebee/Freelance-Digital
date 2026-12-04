package handler

import (
	"errors"
	"log"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/search"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// AssetHandler serves the asset endpoints (spec v2 §8).
type AssetHandler struct {
	Usecases
	limiter Limiter // nil disables rate limiting (tests)
}

// Usecases the handler dispatches to.
type Usecases struct {
	Uploads      *usecase.UploadUsecase
	Registration *usecase.RegistrationUsecase
	Market       *usecase.MarketUsecase
	Commerce     *usecase.CommerceUsecase
	Moderation   *usecase.ModerationUsecase
	Images       *usecase.ImageUsecase
	Cart         *usecase.CartUsecase
	Limits       *usecase.LimitUsecase   // ADR-048 plan limits
	Previews     *usecase.PreviewUsecase // PE-1 Part C; nil = routes not registered
}

// NewAssetHandler constructs an AssetHandler.
func NewAssetHandler(u Usecases, limiter Limiter) *AssetHandler {
	return &AssetHandler{Usecases: u, limiter: limiter}
}

// Register attaches routes under /api/v1/assets. requireIdentity and
// optionalIdentity are goauth.InternalAuth middlewares: identity comes only
// from gateway-signed X-User-* headers, never from raw client headers.
func (h *AssetHandler) Register(app *fiber.App, requireIdentity, optionalIdentity fiber.Handler) {
	// Every public endpoint is rate limited (CLAUDE.md): per account when the
	// caller is signed in, per client IP otherwise.
	read := h.rateLimit("read", 120, time.Minute)
	write := h.rateLimit("write", 60, time.Minute)

	app.Get("/api/v1/categories", optionalIdentity, read, h.categories)
	app.Get("/api/v1/me/assets", requireIdentity, read, h.mine)
	app.Get("/api/v1/me/assets/analytics", requireIdentity, read, h.analytics)
	app.Get("/api/v1/me/assets/limit", requireIdentity, read, h.limit)
	app.Post("/api/v1/me/assets/drafts/from-generation", requireIdentity, write, h.draftFromGeneration) // ADR-060
	cartWrite := h.rateLimit("cart", 60, time.Minute)
	app.Get("/api/v1/me/cart", requireIdentity, read, h.cartList)
	app.Post("/api/v1/me/cart", requireIdentity, cartWrite, h.cartAdd)
	app.Delete("/api/v1/me/cart", requireIdentity, cartWrite, h.cartClear)
	app.Delete("/api/v1/me/cart/:id", requireIdentity, cartWrite, h.cartRemove)
	app.Get("/api/v1/downloads/:token", read, h.download)
	// ADR-050: public license verification (no buyer data) and the caller's licenses.
	app.Get("/api/v1/licenses/:code", optionalIdentity, h.rateLimit("verify", 30, time.Minute), h.verifyLicense)
	app.Get("/api/v1/me/licenses", requireIdentity, read, h.myLicenses)
	app.Get("/api/v1/moderation/assets", requireIdentity, read, h.moderationQueue)
	app.Post("/api/v1/moderation/assets/:id/decision", requireIdentity, write, h.moderationDecision)

	api := app.Group("/api/v1/assets")
	api.Get("/", optionalIdentity, read, h.browse)
	api.Get("/search", optionalIdentity, h.rateLimit("search", 60, time.Minute), h.searchAssets)
	api.Get("/sandbox", requireIdentity, read, h.sandboxCatalog) // ADR-054, before /:id
	// PE-1, before /:id
	api.Get("/receipt-keys", h.rateLimit("receipt-keys", 60, time.Minute), h.receiptKeys)
	api.Post("/", requireIdentity, h.rateLimit("create", 20, time.Hour), h.create)
	api.Get("/:id", optionalIdentity, read, h.get)
	api.Patch("/:id", requireIdentity, write, h.update)
	api.Delete("/:id", requireIdentity, write, h.delete)
	api.Post("/:id/upload-complete", requireIdentity, write, h.uploadComplete)
	api.Post("/:id/upload-session", requireIdentity, write, h.uploadSession) // ADR-060: draft made without a file
	api.Get("/:id/register-params", requireIdentity, h.rateLimit("register-params", 30, time.Minute), h.registerParams)
	api.Post("/:id/register-tx", requireIdentity, write, h.registerTx)
	api.Post("/:id/list", requireIdentity, write, h.saleStatus(true))
	api.Post("/:id/unlist", requireIdentity, write, h.saleStatus(false))
	api.Get("/:id/ownership", optionalIdentity, read, h.ownership)
	api.Get("/:id/verification", optionalIdentity, read, h.verification)
	api.Get("/:id/receipts", optionalIdentity, read, h.receipts)
	api.Post("/:id/download", requireIdentity, write, h.issueDownload)
	api.Post("/:id/track", optionalIdentity, h.rateLimit("track", 60, time.Minute), h.track)

	// Preview images (ADR-035). GET is public: one marketplace page loads a
	// thumbnail per card, hence its own, wider bucket.
	api.Post("/:id/images", requireIdentity, write, h.startImage)
	api.Post("/:id/images/:img/complete", requireIdentity, write, h.imageEdit("complete image", h.Images.Complete))
	api.Post("/:id/images/:img/cover", requireIdentity, write, h.imageEdit("set image cover", h.Images.SetCover))
	api.Delete("/:id/images/:img", requireIdentity, write, h.imageEdit("remove image", h.Images.Remove))
	api.Get("/:id/images/:img/:size", optionalIdentity, h.rateLimit("image", 600, time.Minute), h.imageContent)

	if h.Previews != nil {
		h.registerPreviews(app, api, requireIdentity, optionalIdentity, read, write)
	}
}

// sellerRoles may create and manage assets (user-service RBAC codes).
var sellerRoles = map[string]bool{"FREELANCER": true, "BOTH": true}

func canSell(ident *goauth.Identity) bool {
	for _, r := range ident.Roles {
		if sellerRoles[r] {
			return true
		}
	}
	return false
}

// seller returns the caller when they may sell, or writes 401/403.
func seller(c *fiber.Ctx) (*goauth.Identity, error) {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return nil, Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	if !canSell(ident) {
		return nil, Fail(c, fiber.StatusForbidden, "FORBIDDEN", "only FREELANCER or BOTH accounts can manage assets")
	}
	return ident, nil
}

// fail maps usecase errors onto the envelope; unknown errors are logged and
// hidden behind 500.
func fail(c *fiber.Ctx, op string, err error) error {
	var ve *usecase.ValidationError
	var le *usecase.LimitError
	switch {
	case errors.As(err, &le):
		return FailWithDetails(c, fiber.StatusForbidden, "PROJECT_LIMIT_REACHED",
			"your plan allows no more listed assets; unlist one or upgrade", fiber.Map{"limit": le.Limit, "active": le.Active})
	case errors.As(err, &ve):
		return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", ve.Msg, fiber.Map{"field": ve.Field})
	case errors.Is(err, usecase.ErrWalletRequired):
		return Fail(c, fiber.StatusBadRequest, "WALLET_REQUIRED", "link and verify a wallet (SIWE) before uploading")
	case errors.Is(err, usecase.ErrNotForSale):
		return Fail(c, fiber.StatusBadRequest, "ASSET_NOT_FOR_SALE", "this asset is not for sale")
	case errors.Is(err, usecase.ErrOwnAsset):
		return Fail(c, fiber.StatusBadRequest, "OWN_ASSET", "you cannot buy your own asset")
	case errors.Is(err, usecase.ErrAlreadyOwned):
		return Fail(c, fiber.StatusBadRequest, "ALREADY_OWNED", "you already own this asset")
	case errors.Is(err, repository.ErrCartFull):
		return Fail(c, fiber.StatusBadRequest, "CART_FULL", "a cart holds at most 50 items")
	case errors.Is(err, repository.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "asset not found")
	case errors.Is(err, usecase.ErrUploadIncomplete):
		return Fail(c, fiber.StatusConflict, "UPLOAD_INCOMPLETE", "uploaded parts do not match the upload plan")
	case errors.Is(err, usecase.ErrForbidden):
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "you do not have access to this asset")
	case errors.Is(err, usecase.ErrNotSealed):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "the original is still being processed")
	case errors.Is(err, redisx.ErrTokenGone):
		return Fail(c, fiber.StatusGone, "DOWNLOAD_EXPIRED", "this download link expired or was used up; request a new one")
	case errors.Is(err, usecase.ErrPreconditionRequired):
		return Fail(c, fiber.StatusPreconditionRequired, "PRECONDITION_REQUIRED", "send If-Match with the ETag from GET /assets/:id")
	case errors.Is(err, usecase.ErrPreconditionFailed):
		return Fail(c, fiber.StatusPreconditionFailed, "PRECONDITION_FAILED", "the asset changed since you loaded it; reload and retry")
	case errors.Is(err, usecase.ErrNotRegistered):
		return Fail(c, fiber.StatusConflict, "ASSET_NOT_REGISTERED", "only assets registered on-chain can be listed")
	case errors.Is(err, usecase.ErrFrozen):
		return Fail(c, fiber.StatusConflict, "ASSET_FROZEN", "the asset is off sale while a violation report is reviewed")
	case errors.Is(err, usecase.ErrExclusiveSold):
		return Fail(c, fiber.StatusConflict, "EXCLUSIVE_SOLD", "the exclusive license of this asset is sold: it stays off sale and its licenses cannot change")
	case errors.Is(err, usecase.ErrPriceRequired):
		return Fail(c, fiber.StatusConflict, "PRICE_REQUIRED", "set price_vnd before listing")
	case errors.Is(err, usecase.ErrImageLimit):
		return Fail(c, fiber.StatusConflict, "IMAGE_LIMIT", "an asset can have at most 8 preview images")
	case errors.Is(err, usecase.ErrImageBusy):
		return Fail(c, fiber.StatusServiceUnavailable, "IMAGE_BUSY", "images are being processed; retry in a moment")
	case errors.Is(err, search.ErrUnavailable):
		return Fail(c, fiber.StatusServiceUnavailable, "SEARCH_UNAVAILABLE", "search is temporarily unavailable; browse /assets instead")
	case errors.Is(err, usecase.ErrTxConflict):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "a different register transaction was already reported for this asset")
	case errors.Is(err, usecase.ErrNotPreviewable):
		return Fail(c, fiber.StatusUnprocessableEntity, "NOT_PREVIEWABLE", "this asset or file cannot be previewed")
	case errors.Is(err, usecase.ErrSelectionInvalid):
		return Fail(c, fiber.StatusUnprocessableEntity, "SELECTION_INVALID", "choose 1 to 12 of the listed files")
	case errors.Is(err, usecase.ErrPreviewExists):
		return Fail(c, fiber.StatusConflict, "PREVIEW_EXISTS", "a preview of this kind already exists; delete it first")
	case errors.Is(err, usecase.ErrPreviewChanged):
		return Fail(c, fiber.StatusConflict, "PREVIEW_CHANGED", "the preview changed since you reviewed it; review it again")
	case errors.Is(err, usecase.ErrPreviewQuota):
		return Fail(c, fiber.StatusTooManyRequests, "PREVIEW_QUOTA", "at most 20 previews per day")
	case errors.Is(err, usecase.ErrSiteQuota):
		return Fail(c, fiber.StatusTooManyRequests, "SITE_SESSION_QUOTA", "at most 30 live preview sessions per day")
	case errors.Is(err, usecase.ErrPreviewToken):
		return Fail(c, fiber.StatusForbidden, "PREVIEW_TOKEN", "this preview link expired or was revoked")
	case errors.Is(err, usecase.ErrInvalidState), errors.Is(err, usecase.ErrInvalidTransition), errors.Is(err, repository.ErrStaleState):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "asset is not in a state that allows this operation")
	default:
		log.Printf("%s: %v", op, err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", op+" failed")
	}
}

type createRequest struct {
	Title         string     `json:"title"`
	Description   string     `json:"description"`
	Category      string     `json:"category"`
	AssetType     string     `json:"asset_type"`
	Tags          []string   `json:"tags"`
	License       string     `json:"license"`
	FileName      string     `json:"file_name"`
	FileSize      int64      `json:"file_size"`
	SHA256        string     `json:"sha256"`
	ParentAssetID *uuid.UUID `json:"parent_asset_id"`
}

func (h *AssetHandler) create(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	var req createRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be a JSON object")
	}
	asset, plan, err := h.Uploads.CreateDraft(c.Context(), usecase.CreateInput{
		OwnerID: ident.AccountID, Wallet: ident.Wallet,
		Title: req.Title, Description: req.Description, Category: req.Category,
		AssetType: req.AssetType, Tags: req.Tags, License: req.License,
		FileName: req.FileName, FileSize: req.FileSize, SHA256: req.SHA256,
		ParentAssetID: req.ParentAssetID,
	})
	if err != nil {
		return fail(c, "create asset", err)
	}
	return success(c, fiber.StatusCreated, fiber.Map{"asset": asset, "upload": plan})
}

type uploadCompleteRequest struct {
	Parts []struct {
		N    int    `json:"n"`
		ETag string `json:"etag"`
	} `json:"parts"`
}

func (h *AssetHandler) uploadComplete(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset id must be a UUID")
	}
	var req uploadCompleteRequest
	if err := c.BodyParser(&req); err != nil || len(req.Parts) == 0 {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "parts is required")
	}
	parts := make([]storage.Part, len(req.Parts))
	for i, p := range req.Parts {
		parts[i] = storage.Part{Number: p.N, ETag: p.ETag}
	}
	asset, err := h.Uploads.CompleteUpload(c.Context(), ident.AccountID, id, parts)
	if err != nil {
		return fail(c, "upload complete", err)
	}
	return Accepted(c, asset)
}

// idParam parses :id or writes 400.
func idParam(c *fiber.Ctx) (uuid.UUID, error) {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return uuid.Nil, Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset id must be a UUID")
	}
	return id, nil
}

func (h *AssetHandler) registerParams(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	params, err := h.Registration.Params(c.Context(), ident.AccountID, id)
	if errors.Is(err, usecase.ErrAttestationPending) {
		c.Set(fiber.HeaderRetryAfter, "3")
		return Accepted(c, fiber.Map{"retry_after": 3})
	}
	if err != nil {
		return fail(c, "register params", err)
	}
	return OK(c, params)
}

func (h *AssetHandler) registerTx(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	var req struct {
		TxHash string `json:"tx_hash"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be a JSON object")
	}
	asset, err := h.Registration.SubmitTx(c.Context(), ident.AccountID, id, req.TxHash)
	if err != nil {
		return fail(c, "register tx", err)
	}
	return Accepted(c, asset)
}

func (h *AssetHandler) delete(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset id must be a UUID")
	}
	if err := h.Uploads.Delete(c.Context(), ident.AccountID, id); err != nil {
		return fail(c, "delete asset", err)
	}
	return c.SendStatus(fiber.StatusNoContent)
}
