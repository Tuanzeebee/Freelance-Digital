package privy

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func testClient(t *testing.T, status int, seen *http.Request) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*seen = *r
		w.WriteHeader(status)
	}))
	t.Cleanup(srv.Close)
	c := NewClient("app", "secret")
	c.baseURL = srv.URL
	return c
}

func TestClientDeleteUser_Success_SendsAppCredentials(t *testing.T) {
	var seen http.Request
	if err := testClient(t, http.StatusNoContent, &seen).DeleteUser(context.Background(), "did:privy:abc"); err != nil {
		t.Fatal(err)
	}
	user, pass, _ := seen.BasicAuth()
	if seen.Method != http.MethodDelete || seen.URL.Path != "/v1/users/did:privy:abc" {
		t.Fatalf("%s %s", seen.Method, seen.URL.Path)
	}
	if user != "app" || pass != "secret" || seen.Header.Get("privy-app-id") != "app" {
		t.Fatalf("user=%q header=%q", user, seen.Header.Get("privy-app-id"))
	}
}

func TestClientDeleteUser_Missing_ReturnsNotFound(t *testing.T) {
	var seen http.Request
	err := testClient(t, http.StatusNotFound, &seen).DeleteUser(context.Background(), "did:privy:abc")
	if !errors.Is(err, ErrUserNotFound) {
		t.Fatalf("got %v", err)
	}
}

func TestClientDeleteUser_ServerError_HidesDID(t *testing.T) {
	var seen http.Request
	err := testClient(t, http.StatusBadGateway, &seen).DeleteUser(context.Background(), "did:privy:abc")
	if err == nil || errors.Is(err, ErrUserNotFound) || strings.Contains(err.Error(), "abc") {
		t.Fatalf("got %v", err)
	}
}
