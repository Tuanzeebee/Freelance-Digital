package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// Limiter is the rate limiter port (redisx.RateLimiter).
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error)
}

// clientKey identifies the caller for rate limiting: the account when signed
// identity is present, else the client IP the gateway stamped.
func clientKey(c *fiber.Ctx) string {
	if ident, ok := goauth.IdentityFromContext(c); ok {
		return "acct:" + ident.AccountID.String()
	}
	if xff := c.Get(fiber.HeaderXForwardedFor); xff != "" {
		return "ip:" + strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	return "ip:" + c.IP()
}

// rateLimit allows limit hits per window per caller for scope. A limiter
// outage fails open (availability over strictness) and is logged.
func (h *AssetHandler) rateLimit(scope string, limit int, window time.Duration) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if h.limiter == nil {
			return c.Next()
		}
		ok, retry, err := h.limiter.Allow(c.Context(), scope+":"+clientKey(c), limit, window)
		if err != nil {
			log.Printf("ratelimit %s failing open: %v", scope, err)
			return c.Next()
		}
		if !ok {
			c.Set(fiber.HeaderRetryAfter, strconv.Itoa(int(retry/time.Second)+1))
			return Fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many requests")
		}
		return c.Next()
	}
}

func viewer(c *fiber.Ctx) *uuid.UUID {
	if ident, ok := goauth.IdentityFromContext(c); ok {
		return &ident.AccountID
	}
	return nil
}

func (h *AssetHandler) get(c *fiber.Ctx) error {
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	full, public, err := h.Market.Detail(c.Context(), viewer(c), id)
	if err != nil {
		return fail(c, "get asset", err)
	}
	if full != nil {
		c.Set(fiber.HeaderETag, usecase.ETag(full))
		c.Set(fiber.HeaderCacheControl, "private, no-store")
		return OK(c, full)
	}
	return OK(c, public)
}

func (h *AssetHandler) update(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	id, err := idParam(c)
	if id == uuid.Nil {
		return err
	}
	var p usecase.Patch
	dec := json.NewDecoder(bytes.NewReader(c.Body()))
	dec.DisallowUnknownFields() // content_hash, status, version… are not editable
	if err := dec.Decode(&p); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid body: "+err.Error())
	}
	asset, err := h.Market.Update(c.Context(), ident.AccountID, id, c.Get(fiber.HeaderIfMatch), p)
	if err != nil {
		return fail(c, "update asset", err)
	}
	c.Set(fiber.HeaderETag, usecase.ETag(asset))
	return OK(c, asset)
}

func (h *AssetHandler) saleStatus(list bool) fiber.Handler {
	return func(c *fiber.Ctx) error {
		ident, err := seller(c)
		if ident == nil {
			return err
		}
		id, err := idParam(c)
		if id == uuid.Nil {
			return err
		}
		fn := h.Market.Unlist
		if list {
			fn = h.Market.List
		}
		asset, err := fn(c.Context(), ident.AccountID, id)
		if err != nil {
			return fail(c, "sale status", err)
		}
		return OK(c, asset)
	}
}

func (h *AssetHandler) browse(c *fiber.Ctx) error {
	page, err := h.Market.Browse(c.Context(), usecase.BrowseInput{
		Sort: c.Query("sort"), Category: c.Query("category"), AssetType: c.Query("asset_type"),
		Cursor: c.Query("cursor"), Limit: c.QueryInt("limit"), Sandbox: sandboxViewer(c),
	})
	if err != nil {
		return fail(c, "browse", err)
	}
	return OK(c, page)
}

// sandboxViewer: the caller has the SANDBOX role, so demo listings are for them too (ADR-054).
func sandboxViewer(c *fiber.Ctx) bool {
	ident, ok := goauth.IdentityFromContext(c)
	return ok && slices.Contains(ident.Roles, "SANDBOX")
}

// sandboxCatalog lists the demo listings, for sandbox accounts only (ADR-054).
func (h *AssetHandler) sandboxCatalog(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	if !slices.Contains(ident.Roles, "SANDBOX") {
		return Fail(c, fiber.StatusForbidden, "SANDBOX_REQUIRED", "only sandbox accounts can see demo listings")
	}
	items, err := h.Market.SandboxCatalog(c.Context())
	if err != nil {
		return fail(c, "sandbox catalog", err)
	}
	return OK(c, fiber.Map{"items": items})
}

func queryInt64(c *fiber.Ctx, key string) (*int64, error) {
	v := c.Query(key)
	if v == "" {
		return nil, nil
	}
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil || n < 0 {
		return nil, &usecase.ValidationError{Field: key, Msg: "must be a non-negative integer"}
	}
	return &n, nil
}

func (h *AssetHandler) searchAssets(c *fiber.Ctx) error {
	minVND, err := queryInt64(c, "min_vnd")
	if err != nil {
		return fail(c, "search", err)
	}
	maxVND, err := queryInt64(c, "max_vnd")
	if err != nil {
		return fail(c, "search", err)
	}
	res, err := h.Market.Search(c.Context(), usecase.SearchInput{
		Q: c.Query("q"), Category: c.Query("category"), AssetType: c.Query("asset_type"),
		Sort: c.Query("sort"), MinVND: minVND, MaxVND: maxVND, Page: c.QueryInt("page", 1),
		Limit: c.QueryInt("limit"), Sandbox: sandboxViewer(c),
	})
	if err != nil {
		return fail(c, "search", err)
	}
	return OK(c, res)
}

func (h *AssetHandler) categories(c *fiber.Ctx) error {
	cats, err := h.Market.Categories(c.Context())
	if err != nil {
		return fail(c, "categories", err)
	}
	c.Set(fiber.HeaderCacheControl, "public, max-age=300")
	return OK(c, cats)
}

func (h *AssetHandler) mine(c *fiber.Ctx) error {
	ident, err := seller(c)
	if ident == nil {
		return err
	}
	page, err := h.Market.Mine(c.Context(), ident.AccountID, c.Query("status"), c.Query("cursor"), c.QueryInt("limit"))
	if err != nil {
		return fail(c, "my assets", err)
	}
	return OK(c, page)
}

// verifyLicense: GET /licenses/:code (public, ADR-050 D5). A malformed or
// unknown code is the same 404, so codes cannot be probed by format.
func (h *AssetHandler) verifyLicense(c *fiber.Ctx) error {
	v, err := h.Commerce.VerifyLicense(c.Context(), c.Params("code"))
	if err != nil {
		return fail(c, "verify license", err)
	}
	c.Set(fiber.HeaderCacheControl, "no-store")
	return OK(c, v)
}

// myLicenses: GET /me/licenses[?role=seller] — the certificates the caller
// holds as buyer (default) or granted as seller.
func (h *AssetHandler) myLicenses(c *fiber.Ctx) error {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "authentication required")
	}
	role := c.Query("role", "buyer")
	if role != "buyer" && role != "seller" {
		return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "role must be buyer or seller", fiber.Map{"field": "role"})
	}
	ls, err := h.Commerce.MyLicenses(c.Context(), ident.AccountID, role == "seller")
	if err != nil {
		return fail(c, "my licenses", err)
	}
	c.Set(fiber.HeaderCacheControl, "no-store")
	return OK(c, fiber.Map{"items": ls})
}
