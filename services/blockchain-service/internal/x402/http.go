package x402

import (
	"errors"
	"log"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Mount adds POST /x402/verify and /x402/settle. They are internal: only the
// gateway calls them, and the gateway rate-limits the public route.
// Body: {"payment": "<base64 PAYMENT-SIGNATURE>"}.
func (s *Service) Mount(r fiber.Router) {
	r.Post("/x402/verify", func(c *fiber.Ctx) error { return s.handle(c, false) })
	r.Post("/x402/settle", func(c *fiber.Ctx) error { return s.handle(c, true) })
}

func (s *Service) handle(c *fiber.Ctx, settle bool) error {
	var body struct {
		Payment string `json:"payment"`
	}
	if err := c.BodyParser(&body); err != nil {
		return reply(c, fiber.StatusBadRequest, nil, "invalid_request")
	}
	p, err := Decode(body.Payment)
	if err == nil {
		if settle {
			tx, payer, serr := s.Settle(c.UserContext(), p)
			if err = serr; err == nil {
				// payer and tx only: never the signature or the full payload
				log.Printf("x402 settled: payer %s tx %s", payer.Hex(), tx.Hex())
				return reply(c, fiber.StatusOK, fiber.Map{"success": true, "payer": payer.Hex(),
					"transaction": tx.Hex(), "network": s.Network()}, "")
			}
		} else {
			payer, verr := s.Verify(c.UserContext(), p)
			if err = verr; err == nil {
				return reply(c, fiber.StatusOK, fiber.Map{"isValid": true, "payer": payer.Hex()}, "")
			}
		}
	}
	var e *Error
	if errors.As(err, &e) {
		return reply(c, fiber.StatusPaymentRequired, nil, e.Reason)
	}
	log.Printf("x402 %s failed: %v", c.Path(), err)
	return reply(c, fiber.StatusBadGateway, nil, "chain_unavailable")
}

func reply(c *fiber.Ctx, status int, data any, code string) error {
	var errBody any
	if code != "" {
		errBody = fiber.Map{"code": code, "message": code}
	}
	rid := c.Get("X-Request-ID")
	if rid == "" {
		rid = uuid.NewString()
	}
	return c.Status(status).JSON(fiber.Map{"success": code == "", "data": data, "error": errBody,
		"meta": fiber.Map{"timestamp": time.Now().UTC().Format(time.RFC3339), "request_id": rid}})
}
