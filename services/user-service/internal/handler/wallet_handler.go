package handler

// Wallet endpoints (01_AUTH_WALLET.md §4, auth-3 + auth-8). Kept on
// AuthHandler so SIWE login shares deliverAuth (D1 hybrid cookie/body) and
// the per-key rate limiter with the email flows.

import (
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
)

type walletNonceRequest struct {
	Address string `json:"address" validate:"required,len=42,startswith=0x"`
	ChainID int64  `json:"chainId" validate:"required,gt=0"`
}

// WalletType is the wallet software the client connected through (ADR-028),
// omitted when it could not tell.
type walletVerifyRequest struct {
	Message    string `json:"message" validate:"required"`
	Signature  string `json:"signature" validate:"required,startswith=0x"`
	WalletType string `json:"wallet_type" validate:"omitempty,oneof=metamask okx core"`
}

type walletLinkRequest struct {
	Message    string `json:"message" validate:"required"`
	Signature  string `json:"signature" validate:"required,startswith=0x"`
	Label      string `json:"label" validate:"omitempty,max=100"`
	WalletType string `json:"wallet_type" validate:"omitempty,oneof=metamask okx core"`
}

type walletTypeRequest struct {
	WalletType string `json:"wallet_type" validate:"required,oneof=metamask okx core"`
}

// registerWalletRoutes wires the §4 wallet endpoints. Rate limits per §7.
func (h *AuthHandler) registerWalletRoutes(g fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	// auth-3: SIWE login (public)
	g.Post("/wallet/nonce", rl(RouteLimit{"wallet-nonce", 30, 15 * time.Minute}), h.walletNonce)
	g.Post("/wallet/verify", rl(RouteLimit{"wallet-verify", 20, 15 * time.Minute}), h.walletVerify)
	// auth-8: multi-wallet management (access token required)
	g.Get("/wallets", requireAuth, h.listWallets)
	g.Post("/wallets/nonce", requireAuth, rl(RouteLimit{"wallet-link-nonce", 30, 15 * time.Minute}), h.walletLinkNonce)
	g.Post("/wallets", requireAuth, rl(RouteLimit{"wallet-link", 20, 15 * time.Minute}), h.walletLink)
	g.Delete("/wallets/:id", requireAuth, rl(RouteLimit{"wallet-unlink", 20, 15 * time.Minute}), h.walletUnlink)
	g.Patch("/wallets/:id", requireAuth, rl(RouteLimit{"wallet-type", 30, 15 * time.Minute}), h.walletSetType)
}

func (h *AuthHandler) walletNonce(c *fiber.Ctx) error {
	var req walletNonceRequest
	if !parseBody(c, &req) {
		return nil
	}
	// §7: 10 nonces / 15m per address on top of the per-IP route limit.
	if !h.allowKey(c, "wallet-nonce:addr:"+strings.ToLower(req.Address), 10, 15*time.Minute) {
		return tooMany(c)
	}
	message, err := h.uc.WalletNonce(c.Context(), req.Address, req.ChainID)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"message": message})
}

func (h *AuthHandler) walletVerify(c *fiber.Ctx) error {
	var req walletVerifyRequest
	if !parseBody(c, &req) {
		return nil
	}
	out, err := h.uc.WalletVerify(c.Context(), req.Message, req.Signature, req.WalletType, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	if out.MFARequired {
		// No access token yet: exchange the mfa_token at /auth/mfa/verify.
		return OK(c, fiber.Map{"mfa_required": true, "mfa_token": out.MFAToken})
	}
	return h.deliverAuth(c, out)
}

func (h *AuthHandler) listWallets(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	wallets, err := h.uc.ListWallets(c.Context(), accountID)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"wallets": wallets})
}

func (h *AuthHandler) walletLinkNonce(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	var req walletNonceRequest
	if !parseBody(c, &req) {
		return nil
	}
	if !h.allowKey(c, "wallet-nonce:addr:"+strings.ToLower(req.Address), 10, 15*time.Minute) {
		return tooMany(c)
	}
	message, err := h.uc.WalletLinkNonce(c.Context(), accountID, req.Address, req.ChainID)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"message": message})
}

func (h *AuthHandler) walletLink(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	var req walletLinkRequest
	if !parseBody(c, &req) {
		return nil
	}
	wallet, err := h.uc.WalletLink(c.Context(), accountID, req.Message, req.Signature, req.Label, req.WalletType, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	return Created(c, fiber.Map{"wallet": wallet})
}

func (h *AuthHandler) walletUnlink(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	walletID, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid wallet id")
	}
	if err := h.uc.UnlinkWallet(c.Context(), accountID, walletID, sessionMeta(c)); err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"unlinked": true})
}

func (h *AuthHandler) walletSetType(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	walletID, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid wallet id")
	}
	var req walletTypeRequest
	if !parseBody(c, &req) {
		return nil
	}
	wallet, err := h.uc.SetWalletType(c.Context(), accountID, walletID, req.WalletType)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"wallet": wallet})
}
