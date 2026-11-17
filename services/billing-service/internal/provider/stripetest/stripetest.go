// Package stripetest is an in-memory stand-in for the Stripe API endpoints billing-service calls,
// and signs webhook payloads, for tests in any package. It never talks to Stripe.
package stripetest

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stripe/stripe-go/v87"
	"github.com/stripe/stripe-go/v87/webhook"
)

// WebhookSecret signs test events.
const WebhookSecret = "whsec_test_billing"

// Request is one call the fake received.
type Request struct {
	Method, Path string
	Form         url.Values
	Idempotency  string
}

// Server fakes prices, coupons, checkout sessions and subscriptions.
type Server struct {
	URL     string
	mu      sync.Mutex
	reqs    []Request
	prices  map[string]string // lookup key -> id
	coupons map[string]bool
	n       int
	// FailUpdate makes POST /v1/subscriptions/:id answer a card error.
	FailUpdate bool
}

// New starts a fake Stripe API that closes with the test.
func New(t *testing.T) *Server {
	s := &Server{prices: map[string]string{}, coupons: map[string]bool{}}
	srv := httptest.NewServer(http.HandlerFunc(s.serve))
	t.Cleanup(srv.Close)
	s.URL = srv.URL
	return s
}

// Requests returns the calls received so far whose path starts with prefix.
func (s *Server) Requests(prefix string) []Request {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Request
	for _, r := range s.reqs {
		if strings.HasPrefix(r.Path, prefix) {
			out = append(out, r)
		}
	}
	return out
}

func (s *Server) serve(w http.ResponseWriter, r *http.Request) {
	_ = r.ParseForm()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.reqs = append(s.reqs, Request{Method: r.Method, Path: r.URL.Path, Form: r.Form, Idempotency: r.Header.Get("Idempotency-Key")})
	s.n++
	w.Header().Set("Content-Type", "application/json")
	p := r.URL.Path
	switch {
	case r.Method == "GET" && p == "/v1/prices":
		data := []any{}
		if id, ok := s.prices[r.Form.Get("lookup_keys[0]")]; ok {
			data = append(data, map[string]any{"id": id, "object": "price"})
		}
		write(w, 200, map[string]any{"object": "list", "data": data, "has_more": false, "url": "/v1/prices"})
	case r.Method == "POST" && p == "/v1/prices":
		id := fmt.Sprintf("price_%d", s.n)
		s.prices[r.Form.Get("lookup_key")] = id
		write(w, 200, map[string]any{"id": id, "object": "price"})
	case r.Method == "GET" && strings.HasPrefix(p, "/v1/coupons/"):
		id := strings.TrimPrefix(p, "/v1/coupons/")
		if !s.coupons[id] {
			write(w, 404, map[string]any{"error": map[string]any{"type": "invalid_request_error", "code": "resource_missing"}})
			return
		}
		write(w, 200, map[string]any{"id": id, "object": "coupon"})
	case r.Method == "POST" && p == "/v1/coupons":
		s.coupons[r.Form.Get("id")] = true
		write(w, 200, map[string]any{"id": r.Form.Get("id"), "object": "coupon"})
	case r.Method == "POST" && p == "/v1/checkout/sessions":
		id := "cs_test_" + r.Form.Get("client_reference_id")
		write(w, 200, map[string]any{"id": id, "object": "checkout.session", "url": "https://checkout.stripe.test/" + id})
	case r.Method == "GET" && strings.HasPrefix(p, "/v1/subscriptions/"):
		id := strings.TrimPrefix(p, "/v1/subscriptions/")
		write(w, 200, map[string]any{"id": id, "object": "subscription",
			"items": map[string]any{"object": "list", "data": []any{map[string]any{"id": "si_" + id, "object": "subscription_item"}}}})
	case r.Method == "POST" && strings.HasPrefix(p, "/v1/subscriptions/"):
		if s.FailUpdate {
			write(w, 402, map[string]any{"error": map[string]any{"type": "card_error", "code": "card_declined"}})
			return
		}
		id := strings.TrimPrefix(p, "/v1/subscriptions/")
		write(w, 200, map[string]any{"id": id, "object": "subscription", "latest_invoice": fmt.Sprintf("in_upgrade_%d_%d", time.Now().UnixNano(), s.n)})
	default:
		write(w, 404, map[string]any{"error": map[string]any{"type": "invalid_request_error", "code": "resource_missing"}})
	}
}

func write(w http.ResponseWriter, status int, v any) {
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// Event builds a webhook body of type typ wrapping object, created at created, signed now.
func Event(id, typ string, object map[string]any, created time.Time) (body []byte, signature string) {
	return SignedAt(id, typ, object, created, time.Now())
}

// SignedAt is Event with the signature timestamp chosen (to test the 300 s tolerance).
func SignedAt(id, typ string, object map[string]any, created, signed time.Time) (body []byte, signature string) {
	raw, _ := json.Marshal(map[string]any{"id": id, "object": "event", "type": typ, "api_version": stripe.APIVersion,
		"created": created.Unix(), "data": map[string]any{"object": object}})
	p := webhook.GenerateTestSignedPayload(&webhook.UnsignedPayload{Payload: raw, Secret: WebhookSecret, Timestamp: signed})
	return p.Payload, p.Header
}

// SessionCompleted is a paid checkout.session.completed object for invoice with amount đồng.
func SessionCompleted(invoiceID, subscriptionID string, amount int64) map[string]any {
	return map[string]any{"id": "cs_test_" + invoiceID, "object": "checkout.session", "client_reference_id": invoiceID,
		"payment_status": "paid", "amount_total": amount, "currency": "vnd", "subscription": subscriptionID}
}

// Invoice is a Stripe invoice object of a subscription.
func Invoice(id, subscriptionID, reason string, amountPaid int64) map[string]any {
	return InvoiceWithMeta(id, subscriptionID, reason, amountPaid, nil)
}

// InvoiceWithMeta is Invoice carrying the subscription's metadata, as Stripe copies it onto invoices.
func InvoiceWithMeta(id, subscriptionID, reason string, amountPaid int64, meta map[string]string) map[string]any {
	return map[string]any{"id": id, "object": "invoice", "billing_reason": reason, "amount_paid": amountPaid,
		"currency": "vnd", "parent": map[string]any{"type": "subscription_details",
			"subscription_details": map[string]any{"subscription": subscriptionID, "metadata": meta}}}
}
