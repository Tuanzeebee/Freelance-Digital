package handler

import (
	"encoding/json"
	"errors"
	"log"
	"sort"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

const maxBatchQueries = 25

// AdminHandler serves Prova Admin's query engine and dashboards (ADR-036).
type AdminHandler struct {
	q     *usecase.AdminQueryUsecase
	audit *usecase.AuditWriter
}

func NewAdminHandler(q *usecase.AdminQueryUsecase, audit *usecase.AuditWriter) *AdminHandler {
	return &AdminHandler{q: q, audit: audit}
}

// Register adds each route with its own guards. Never a Group("/admin",
// guards...): Fiber would mount the guards on every /admin/* path, /admin/kyc
// (KYC_REVIEW_ALL) included.
func (h *AdminHandler) Register(r fiber.Router, guards ...fiber.Handler) {
	with := func(fn fiber.Handler) []fiber.Handler { return append(append([]fiber.Handler{}, guards...), fn) }
	r.Get("/admin/datasets", with(h.datasets)...)
	r.Post("/admin/query", with(h.query)...)
	r.Get("/admin/dashboards", with(h.listDashboards)...)
	r.Post("/admin/dashboards", with(h.createDashboard)...)
	r.Put("/admin/dashboards/:id", with(h.updateDashboard)...)
	r.Delete("/admin/dashboards/:id", with(h.deleteDashboard)...)
}

func internalError(c *fiber.Ctx, where string, err error) error {
	log.Printf("admin %s: %v", where, err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "internal error")
}

func (h *AdminHandler) datasets(c *fiber.Ctx) error {
	ds, err := h.q.Datasets(c.Context())
	if err != nil {
		return internalError(c, "datasets", err)
	}
	return OK(c, fiber.Map{"datasets": ds})
}

func (h *AdminHandler) query(c *fiber.Ctx) error {
	var body struct {
		Queries []entity.QuerySpec `json:"queries"`
	}
	if err := json.Unmarshal(c.Body(), &body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be {queries: QuerySpec[]}")
	}
	if n := len(body.Queries); n < 1 || n > maxBatchQueries {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "queries must hold 1..25 specs")
	}
	results := h.q.RunBatch(c.Context(), body.Queries)
	h.auditQuery(c, body.Queries)
	return OK(c, fiber.Map{"results": results})
}

// auditQuery records which datasets and columns were read, never the filter
// values (they may be emails).
func (h *AdminHandler) auditQuery(c *fiber.Ctx, specs []entity.QuerySpec) {
	if h.audit == nil {
		return
	}
	datasets, columns := map[string]bool{}, map[string]bool{}
	for _, s := range specs {
		datasets[s.Dataset] = true
		for _, col := range s.Columns {
			columns[col] = true
		}
		for _, d := range s.Dimensions {
			columns[d.Column] = true
		}
		for _, m := range s.Measures {
			if m.Column != "" {
				columns[m.Column] = true
			}
		}
		for _, f := range s.Filters {
			columns[f.Column] = true
		}
	}
	keys := func(m map[string]bool) []string {
		out := make([]string, 0, len(m))
		for k := range m {
			out = append(out, k)
		}
		sort.Strings(out)
		return out
	}
	meta, _ := json.Marshal(map[string][]string{"datasets": keys(datasets), "columns": keys(columns)})
	var account *uuid.UUID
	if id, ok := middleware.AccountIDFromContext(c); ok {
		account = &id
	}
	h.audit.Enqueue(entity.AuditLog{
		AccountID:    account,
		IPAddress:    c.IP(),
		UserAgent:    string(c.Request().Header.UserAgent()),
		Action:       "ADMIN_QUERY",
		ResourceType: "admin_query",
		Metadata:     meta,
	})
}

func (h *AdminHandler) listDashboards(c *fiber.Ctx) error {
	d, err := h.q.ListDashboards(c.Context())
	if err != nil {
		return internalError(c, "dashboards", err)
	}
	return OK(c, fiber.Map{"dashboards": d})
}

type dashboardBody struct {
	Name    string          `json:"name"`
	Widgets []entity.Widget `json:"widgets"`
	Version int             `json:"version"`
}

func (h *AdminHandler) createDashboard(c *fiber.Ctx) error {
	var b dashboardBody
	if err := json.Unmarshal(c.Body(), &b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid dashboard body")
	}
	by, _ := middleware.AccountIDFromContext(c)
	d, err := h.q.SaveDashboard(c.Context(), nil, 0, b.Name, b.Widgets, by)
	if err != nil {
		return h.dashboardError(c, err)
	}
	return Created(c, d)
}

func (h *AdminHandler) updateDashboard(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "id must be a UUID")
	}
	var b dashboardBody
	if err := json.Unmarshal(c.Body(), &b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid dashboard body")
	}
	if b.Version < 1 {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "version is required")
	}
	by, _ := middleware.AccountIDFromContext(c)
	d, err := h.q.SaveDashboard(c.Context(), &id, b.Version, b.Name, b.Widgets, by)
	if err != nil {
		return h.dashboardError(c, err)
	}
	return OK(c, d)
}

func (h *AdminHandler) deleteDashboard(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "id must be a UUID")
	}
	if err := h.q.DeleteDashboard(c.Context(), id); err != nil {
		return h.dashboardError(c, err)
	}
	return OK(c, fiber.Map{"id": id})
}

func (h *AdminHandler) dashboardError(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrInvalidDashboard):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, repository.ErrDashboardConflict):
		return Fail(c, fiber.StatusConflict, "DASHBOARD_CONFLICT", "another admin changed this dashboard; reload it or save it as a new dashboard")
	case errors.Is(err, repository.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "dashboard not found")
	}
	return internalError(c, "dashboard", err)
}

// AdminUserHandler bans and unbans accounts (ADR-036 D11).
type AdminUserHandler struct{ u *usecase.AdminUserUsecase }

func NewAdminUserHandler(u *usecase.AdminUserUsecase) *AdminUserHandler {
	return &AdminUserHandler{u: u}
}

// Register adds the routes one by one with their guards, as AdminHandler does.
func (h *AdminUserHandler) Register(r fiber.Router, guards ...fiber.Handler) {
	with := func(fn fiber.Handler) []fiber.Handler { return append(append([]fiber.Handler{}, guards...), fn) }
	r.Post("/admin/users/:id/ban", with(h.ban)...)
	r.Post("/admin/users/:id/unban", with(h.unban)...)
}

func (h *AdminUserHandler) ban(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "id must be a UUID")
	}
	var b struct {
		Reason string     `json:"reason"`
		Until  *time.Time `json:"until"`
	}
	if err := json.Unmarshal(c.Body(), &b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be {reason, until?} with until in RFC 3339")
	}
	actor, _ := middleware.AccountIDFromContext(c)
	if err := h.u.Ban(c.Context(), actor, id, b.Reason, b.Until); err != nil {
		return banError(c, err)
	}
	return OK(c, fiber.Map{"account_id": id, "is_banned": true})
}

func (h *AdminUserHandler) unban(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "id must be a UUID")
	}
	actor, _ := middleware.AccountIDFromContext(c)
	if err := h.u.Unban(c.Context(), actor, id); err != nil {
		return banError(c, err)
	}
	return OK(c, fiber.Map{"account_id": id, "is_banned": false})
}

func banError(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrInvalidBan):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, usecase.ErrCannotBanSelf):
		return Fail(c, fiber.StatusBadRequest, "CANNOT_BAN_SELF", err.Error())
	case errors.Is(err, usecase.ErrProtectedAccount):
		return Fail(c, fiber.StatusForbidden, "PROTECTED_ACCOUNT", err.Error())
	case errors.Is(err, usecase.ErrAccountNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "account not found")
	}
	return internalError(c, "ban", err)
}
