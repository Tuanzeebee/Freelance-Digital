package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

type draftFromGenerationRequest struct {
	Receipt string `json:"receipt"`
	Output  string `json:"output"`
}

// draftFromGeneration is POST /me/assets/drafts/from-generation (ADR-060 §9.3): mcp-server posts
// the receipt and output it read from billing itself; the model never supplies them.
func (h *AssetHandler) draftFromGeneration(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	var req draftFromGenerationRequest
	if err := c.BodyParser(&req); err != nil || req.Receipt == "" || req.Output == "" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "receipt and output are required")
	}
	r, err := h.Uploads.CreateDraftFromGeneration(c.Context(), ident.AccountID, ident.Wallet, req.Receipt, req.Output)
	var de *usecase.DraftExistsError
	switch {
	case err == nil:
		return success(c, fiber.StatusCreated, r)
	case errors.As(err, &de):
		return FailWithDetails(c, fiber.StatusConflict, "DRAFT_ALREADY_EXISTS", "this AI result already made a draft", de.Existing)
	case errors.Is(err, usecase.ErrDraftsOff):
		return Fail(c, fiber.StatusServiceUnavailable, "DRAFTS_UNAVAILABLE", "drafts from AI results are not available")
	case errors.Is(err, usecase.ErrOutputInvalid):
		return Fail(c, fiber.StatusBadRequest, "OUTPUT_INVALID", "the AI result is not an asset listing")
	case errors.Is(err, goauth.ErrReceiptExpired):
		return Fail(c, fiber.StatusGone, "RECEIPT_EXPIRED", "this AI result is older than 24 hours; run it again")
	case errors.Is(err, goauth.ErrReceiptWrongAccount):
		return Fail(c, fiber.StatusForbidden, "RECEIPT_WRONG_ACCOUNT", "this AI result belongs to another account")
	case errors.Is(err, goauth.ErrReceiptWrongAction):
		return Fail(c, fiber.StatusBadRequest, "RECEIPT_WRONG_ACTION", "this AI result is not an asset listing")
	case errors.Is(err, goauth.ErrReceiptOutputMismatch):
		return Fail(c, fiber.StatusBadRequest, "OUTPUT_MISMATCH", "the AI result was changed")
	case errors.Is(err, goauth.ErrReceiptInvalid):
		return Fail(c, fiber.StatusForbidden, "RECEIPT_INVALID", "the AI result is not signed by Prova")
	}
	return fail(c, "draft from generation", err)
}

// uploadSession is POST /assets/:id/upload-session: the seller confirms the draft's details on
// the upload screen and gets the presigned upload, as POST /assets returns it.
func (h *AssetHandler) uploadSession(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "asset id must be a UUID")
	}
	var req createRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be a JSON object")
	}
	asset, plan, err := h.Uploads.OpenUploadSession(c.Context(), id, usecase.CreateInput{
		OwnerID: ident.AccountID, Wallet: ident.Wallet,
		Title: req.Title, Description: req.Description, Category: req.Category,
		AssetType: req.AssetType, Tags: req.Tags, License: req.License,
		FileName: req.FileName, FileSize: req.FileSize, SHA256: req.SHA256,
	})
	if errors.Is(err, usecase.ErrDraftsOff) {
		return Fail(c, fiber.StatusServiceUnavailable, "DRAFTS_UNAVAILABLE", "drafts from AI results are not available")
	}
	if err != nil {
		return fail(c, "upload session", err)
	}
	return success(c, fiber.StatusOK, fiber.Map{"asset": asset, "upload": plan})
}
