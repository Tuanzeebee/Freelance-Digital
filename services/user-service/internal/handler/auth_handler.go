package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// AuthHandler exposes /auth/* endpoints.
type AuthHandler struct {
	uc *usecase.AuthUsecase
}

// NewAuthHandler constructs an AuthHandler.
func NewAuthHandler(uc *usecase.AuthUsecase) *AuthHandler {
	return &AuthHandler{uc: uc}
}

// Register wires /auth/* under the given group.
func (h *AuthHandler) Register(r fiber.Router) {
	g := r.Group("/auth")
	g.Post("/register", h.register)
	g.Post("/login", h.login)
	g.Post("/refresh", h.refresh)
	g.Post("/logout", h.logout)
}

type registerRequest struct {
	Username    string `json:"username"`
	Email       string `json:"email"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
}

func (h *AuthHandler) register(c *fiber.Ctx) error {
	var req registerRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	out, err := h.uc.Register(c.Context(), usecase.RegisterInput{
		Username:    req.Username,
		Email:       req.Email,
		Password:    req.Password,
		DisplayName: req.DisplayName,
	})
	if err != nil {
		return mapAuthError(c, err)
	}
	return Created(c, out)
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *AuthHandler) login(c *fiber.Ctx) error {
	var req loginRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	out, err := h.uc.LoginWithPassword(c.Context(), req.Email, req.Password)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, out)
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

func (h *AuthHandler) refresh(c *fiber.Ctx) error {
	var req refreshRequest
	if err := c.BodyParser(&req); err != nil || req.RefreshToken == "" {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "refresh_token required")
	}
	out, err := h.uc.Refresh(c.Context(), req.RefreshToken)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, out)
}

func (h *AuthHandler) logout(c *fiber.Ctx) error {
	var req refreshRequest
	if err := c.BodyParser(&req); err != nil || req.RefreshToken == "" {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "refresh_token required")
	}
	if err := h.uc.Logout(c.Context(), req.RefreshToken); err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	return OK(c, fiber.Map{"revoked": true})
}

func mapAuthError(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrInvalidCredentials):
		return Fail(c, fiber.StatusUnauthorized, "INVALID_CREDENTIALS", err.Error())
	case errors.Is(err, usecase.ErrInvalidToken):
		return Fail(c, fiber.StatusUnauthorized, "INVALID_TOKEN", err.Error())
	case errors.Is(err, usecase.ErrAccountBanned):
		return Fail(c, fiber.StatusForbidden, "ACCOUNT_BANNED", err.Error())
	case errors.Is(err, usecase.ErrEmailTaken):
		return Fail(c, fiber.StatusConflict, "EMAIL_TAKEN", err.Error())
	case errors.Is(err, usecase.ErrUsernameTaken):
		return Fail(c, fiber.StatusConflict, "USERNAME_TAKEN", err.Error())
	default:
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
}
