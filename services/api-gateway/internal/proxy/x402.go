package proxy

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	fiberproxy "github.com/gofiber/fiber/v2/middleware/proxy"
	"github.com/google/uuid"
)

// x402 v2 HTTP transport headers (ADR-063 §x402); each value is base64 JSON.
const (
	headerPaymentRequired  = "PAYMENT-REQUIRED"
	headerPaymentSignature = "PAYMENT-SIGNATURE"
	headerPaymentResponse  = "PAYMENT-RESPONSE"
)

// X402Config is the paywall on the similarity check. Testnet USDC on Fuji
// only; verify and settle run in blockchain-service, which holds the key.
type X402Config struct {
	Enabled              bool
	BlockchainServiceURL string
	Network              string // CAIP-2, eip155:43113
	Asset, PayTo         string
	Amount               string // atomic USDC units
}

func x402FromEnv() *X402Config {
	return &X402Config{Enabled: envOr("X402_ENABLED", "false") == "true",
		BlockchainServiceURL: envOr("BLOCKCHAIN_SERVICE_URL", "http://blockchain-service:8083"),
		Network:              envOr("X402_NETWORK", "eip155:43113"),
		Asset:                envOr("X402_USDC", "0x5425890298aed601595a70AB815c96711a31Bc65"),
		PayTo:                envOr("X402_PAY_TO", ""), Amount: envOr("X402_PRICE_ATOMIC", "10000")}
}

// settle waits for the Fuji receipt, so allow a little longer than one block.
var x402Client = &http.Client{Timeout: 60 * time.Second}

// x402Paywall runs verify → serve → settle: the upstream answer is buffered
// and only returned once the payment settled; an upstream error is returned
// as is and nothing is settled.
func x402Paywall(cfg *X402Config, upstreamURL string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		payment := strings.Clone(c.Get(headerPaymentSignature)) // fiber strings alias the request buffer, reused by the proxy call
		if payment == "" {
			return paymentRequired(c, cfg, "payment_required")
		}
		status, _, code, err := x402Call(c, cfg, "/x402/verify", payment)
		if err != nil || (status != fiber.StatusOK && status != fiber.StatusPaymentRequired) {
			return fail(c, fiber.StatusBadGateway, "PAYMENT_UNAVAILABLE", "payment check is unavailable; nothing was charged")
		}
		if status == fiber.StatusPaymentRequired {
			return paymentRequired(c, cfg, code)
		}

		c.Request().Header.Del(headerPaymentSignature)
		c.Request().Header.Set(fiber.HeaderXForwardedFor, c.IP())
		if err := fiberproxy.Do(c, upstreamURL); err != nil {
			return fmt.Errorf("proxy.x402Paywall: upstream: %w", err)
		}
		if s := c.Response().StatusCode(); s < 200 || s > 299 {
			return nil // not served, not charged (Review Focus #5)
		}

		status, data, code, err := x402Call(c, cfg, "/x402/settle", payment)
		if err != nil || (status != fiber.StatusOK && status != fiber.StatusPaymentRequired) {
			c.Response().Reset()
			return fail(c, fiber.StatusBadGateway, "PAYMENT_UNAVAILABLE", "payment could not be settled; try again")
		}
		if status == fiber.StatusPaymentRequired {
			c.Response().Reset()
			return paymentRequired(c, cfg, code)
		}
		c.Set(headerPaymentResponse, base64.StdEncoding.EncodeToString(data))
		return nil
	}
}

// x402Call posts the payment to blockchain-service and returns the HTTP
// status, the envelope's data (raw JSON) and its error code.
func x402Call(c *fiber.Ctx, cfg *X402Config, path, payment string) (int, json.RawMessage, string, error) {
	body, _ := json.Marshal(map[string]string{"payment": payment})
	req, err := http.NewRequestWithContext(c.UserContext(), http.MethodPost, cfg.BlockchainServiceURL+path, bytes.NewReader(body))
	if err != nil {
		return 0, nil, "", fmt.Errorf("proxy.x402Call: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := x402Client.Do(req)
	if err != nil {
		return 0, nil, "", fmt.Errorf("proxy.x402Call: %w", err)
	}
	defer resp.Body.Close()
	var env struct {
		Data  json.RawMessage `json:"data"`
		Error *struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&env); err != nil {
		return resp.StatusCode, nil, "", fmt.Errorf("proxy.x402Call: decode: %w", err)
	}
	code := ""
	if env.Error != nil {
		code = env.Error.Code
	}
	return resp.StatusCode, env.Data, code, nil
}

// paymentRequired answers 402 with the x402 PaymentRequired object both in
// the PAYMENT-REQUIRED header and next to the platform envelope in the body
// (the envelope exception in ADR-063).
func paymentRequired(c *fiber.Ctx, cfg *X402Config, reason string) error {
	pr := fiber.Map{
		"x402Version": 2,
		"resource": fiber.Map{"url": c.BaseURL() + c.Path(), "description": "Prova similarity check (Fuji testnet)",
			"mimeType": "application/json"},
		"accepts": []fiber.Map{{"scheme": "exact", "network": cfg.Network, "amount": cfg.Amount, "asset": cfg.Asset,
			"payTo": cfg.PayTo, "maxTimeoutSeconds": 60, "extra": fiber.Map{"name": "USD Coin", "version": "2"}}},
	}
	if reason != "payment_required" {
		pr["error"] = reason
	}
	raw, _ := json.Marshal(pr)
	c.Set(headerPaymentRequired, base64.StdEncoding.EncodeToString(raw))
	body := fiber.Map{"success": false, "data": nil,
		"error": fiber.Map{"code": reason, "message": "pay 0.01 testnet USDC on Avalanche Fuji with x402 to run this check"},
		"meta":  fiber.Map{"timestamp": time.Now().UTC().Format(time.RFC3339), "request_id": uuid.NewString()}}
	for k, v := range pr {
		if k != "error" { // the envelope's error object carries the same reason
			body[k] = v
		}
	}
	return c.Status(fiber.StatusPaymentRequired).JSON(body)
}
