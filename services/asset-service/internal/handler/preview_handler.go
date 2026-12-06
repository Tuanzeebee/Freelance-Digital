package handler

import (
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// registerPreviews attaches PE-1 Part C routes (spec §7, D-17). Images are fetched by <img>, which
// carries no sign-in: the 15-minute key in ?s= stands for the viewer it was issued to.
func (h *AssetHandler) registerPreviews(app *fiber.App, api fiber.Router, requireIdentity, optionalIdentity, read, write fiber.Handler) {
	pages := h.rateLimit("preview-page", 600, time.Minute)
	api.Get("/:id/preview-options", requireIdentity, read, h.previewOptions)
	api.Get("/:id/previews", optionalIdentity, read, h.previewList)
	api.Post("/:id/previews", requireIdentity, write, h.previewCreate)
	api.Post("/:id/previews/:pid/selection", requireIdentity, write, h.previewSelect)
	api.Post("/:id/previews/:pid/publish", requireIdentity, write, h.previewPublish)
	api.Post("/:id/previews/:pid/unpublish", requireIdentity, write, h.previewUnpublish)
	api.Delete("/:id/previews/:pid", requireIdentity, write, h.previewDelete)
	api.Post("/:id/previews/:pid/site-session", requireIdentity, h.rateLimit("site-session", 30, time.Minute), h.previewSiteSession)
	api.Post("/:id/preview-sessions", optionalIdentity, h.rateLimit("preview-session", 30, time.Minute), h.previewSession)
	api.Get("/:id/previews/:pid/pages/:n/:size", pages, h.previewImage(usecase.PreviewPage))
	api.Get("/:id/previews/:pid/candidates/:n", pages, h.previewImage(usecase.PreviewCandidate))
	app.Post("/api/v1/moderation/assets/:id/previews/:pid/disable", requireIdentity, write, h.previewDisable)
}

// ownerPreview is what owner actions answer with.
func ownerPreview(p *entity.Preview) fiber.Map {
	return fiber.Map{"id": p.ID, "strategy": p.Strategy, "status": p.Status, "error_code": p.ErrorCode, "published": p.Published,
		"output_hash": p.OutputHash, "preview_hash": p.PreviewHash, "labels": p.Labels, "selection": p.Selection, "site_root": p.SiteRoot}
}

func previewIDs(c *fiber.Ctx) (uuid.UUID, uuid.UUID, error) {
	id, err := idParam(c)
	if id == uuid.Nil {
		return uuid.Nil, uuid.Nil, err
	}
	pid, perr := uuid.Parse(c.Params("pid"))
	if perr != nil {
		return uuid.Nil, uuid.Nil, Fail(c, fiber.StatusBadRequest, "INVALID_ID", "preview id must be a UUID")
	}
	return id, pid, nil
}

func signedIn(c *fiber.Ctx) (*goauth.Identity, error) {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return nil, Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	return ident, nil
}

func (h *AssetHandler) previewOptions(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	opts, err := h.Previews.Options(c.Context(), ident.AccountID, id)
	if err != nil {
		return fail(c, "preview options", err)
	}
	return OK(c, fiber.Map{"options": opts})
}

func (h *AssetHandler) previewList(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	list, err := h.Previews.List(c.Context(), viewer(c), isModerator(c), id)
	if err != nil {
		return fail(c, "previews", err)
	}
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	return OK(c, list)
}

func (h *AssetHandler) previewCreate(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	var body struct {
		Strategy       string `json:"strategy"`
		SourcePath     string `json:"source_path"`
		SiteRoot       string `json:"site_root"`       // site
		ConsentVersion string `json:"consent_version"` // site: the opt-in the seller ticked
		AutoPublish    bool   `json:"auto_publish"`    // confirmed in the upload form: publish once READY
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	var p *entity.Preview
	if body.Strategy == entity.PreviewSite {
		p, err = h.Previews.CreateSite(c.Context(), ident.AccountID, id, body.SiteRoot, body.ConsentVersion, body.AutoPublish)
	} else {
		p, err = h.Previews.Create(c.Context(), ident.AccountID, id, body.Strategy, body.SourcePath, body.AutoPublish)
	}
	if err != nil {
		return fail(c, "create preview", err)
	}
	return Accepted(c, ownerPreview(p))
}

func (h *AssetHandler) previewSelect(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, pid, err := previewIDs(c)
	if pid == uuid.Nil {
		return err
	}
	var body struct {
		SourcePaths []string `json:"source_paths"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	p, err := h.Previews.Select(c.Context(), ident.AccountID, id, pid, body.SourcePaths)
	if err != nil {
		return fail(c, "select preview images", err)
	}
	return Accepted(c, ownerPreview(p))
}

func (h *AssetHandler) previewPublish(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, pid, err := previewIDs(c)
	if pid == uuid.Nil {
		return err
	}
	var body struct {
		OutputHash string `json:"output_hash"`
		Labels     string `json:"labels"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	p, err := h.Previews.Publish(c.Context(), ident.AccountID, id, pid, body.OutputHash, body.Labels)
	if err != nil {
		return fail(c, "publish preview", err)
	}
	return OK(c, ownerPreview(p))
}

func (h *AssetHandler) previewUnpublish(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, pid, err := previewIDs(c)
	if pid == uuid.Nil {
		return err
	}
	p, err := h.Previews.Unpublish(c.Context(), ident.AccountID, id, pid)
	if err != nil {
		return fail(c, "unpublish preview", err)
	}
	return OK(c, ownerPreview(p))
}

func (h *AssetHandler) previewDelete(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, pid, err := previewIDs(c)
	if pid == uuid.Nil {
		return err
	}
	if err := h.Previews.Delete(c.Context(), ident.AccountID, id, pid); err != nil {
		return fail(c, "delete preview", err)
	}
	return OK(c, fiber.Map{"deleted": true})
}

func (h *AssetHandler) previewSession(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	var body struct {
		PreviewID string `json:"preview_id"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	pid, perr := uuid.Parse(body.PreviewID)
	if perr != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "preview_id must be a UUID")
	}
	tok, exp, err := h.Previews.Session(c.Context(), viewer(c), isModerator(c), id, pid)
	if err != nil {
		return fail(c, "preview session", err)
	}
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	return success(c, fiber.StatusCreated, fiber.Map{"token": tok, "expires_at": exp.UTC()})
}

// previewSiteSession opens a 15-minute session on an interactive site preview (PE-2 Part B): signed-in
// only (Q5), the URL's first DNS label is the session.
func (h *AssetHandler) previewSiteSession(c *fiber.Ctx) error {
	ident, err := signedIn(c)
	if ident == nil {
		return err
	}
	id, pid, err := previewIDs(c)
	if pid == uuid.Nil {
		return err
	}
	u, exp, err := h.Previews.SiteSession(c.Context(), ident.AccountID, isModerator(c), id, pid)
	if err != nil {
		return fail(c, "site session", err)
	}
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	return success(c, fiber.StatusCreated, fiber.Map{"url": u, "expires_at": exp.UTC()})
}

func (h *AssetHandler) previewImage(kind string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		id, pid, err := previewIDs(c)
		if pid == uuid.Nil {
			return err
		}
		n, nerr := strconv.Atoi(c.Params("n"))
		if nerr != nil || n < 0 || n > entity.MaxPreviewCandidates {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "no such page")
		}
		size := c.Params("size", "thumb")
		data, err := h.Previews.Page(c.Context(), id, pid, kind, n, size, c.Query("s"))
		if err != nil {
			return fail(c, "preview image", err)
		}
		return sendPreviewJPEG(c, data)
	}
}

// sendPreviewJPEG: bytes Prova encoded itself, never cached, so a revocation is immediate.
func sendPreviewJPEG(c *fiber.Ctx, data []byte) error {
	c.Set(fiber.HeaderContentType, "image/jpeg")
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
	c.Set(fiber.HeaderContentSecurityPolicy, "default-src 'none'")
	return c.Send(data)
}

func (h *AssetHandler) previewDisable(c *fiber.Ctx) error {
	ident, err := moderator(c)
	if ident == nil {
		return err
	}
	id, pid, err := previewIDs(c)
	if pid == uuid.Nil {
		return err
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if err := h.Previews.Disable(c.Context(), ident.AccountID, id, pid, body.Reason); err != nil {
		return fail(c, "disable preview", err)
	}
	return OK(c, fiber.Map{"disabled": true})
}
