package push

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func newFCM(t *testing.T, send http.HandlerFunc) (*FCM, *int) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, _ := x509.MarshalPKCS8PrivateKey(key)
	mints := 0
	oauth := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("grant_type") != "urn:ietf:params:oauth:grant-type:jwt-bearer" || strings.Count(r.Form.Get("assertion"), ".") != 2 {
			w.WriteHeader(400)
			return
		}
		mints++
		_, _ = io.WriteString(w, `{"access_token":"at","expires_in":3600}`)
	}))
	t.Cleanup(oauth.Close)
	sa, _ := json.Marshal(map[string]string{
		"project_id": "p", "client_email": "x@p.iam", "token_uri": oauth.URL,
		"private_key": string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
	})
	f, err := New(sa)
	if err != nil {
		t.Fatal(err)
	}
	fcm := httptest.NewServer(send)
	t.Cleanup(fcm.Close)
	f.SendURL = fcm.URL
	return f, &mints
}

func TestFCM_Send_HighPriorityDataWithCachedToken(t *testing.T) {
	var body map[string]map[string]any
	f, mints := newFCM(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer at" {
			w.WriteHeader(401)
			return
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		_, _ = io.WriteString(w, `{"name":"m"}`)
	})
	for range 2 {
		if err := f.Send(context.Background(), "tok", map[string]string{"kind": "chat.message"}); err != nil {
			t.Fatal(err)
		}
	}
	m := body["message"]
	if m["token"] != "tok" || m["data"].(map[string]any)["kind"] != "chat.message" || m["android"].(map[string]any)["priority"] != "HIGH" {
		t.Fatalf("message = %v", m)
	}
	if *mints != 1 {
		t.Fatalf("minted %d access tokens, want 1 (cached)", *mints)
	}
}

func TestFCM_Send_UnregisteredToken(t *testing.T) {
	f, _ := newFCM(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(404)
		_, _ = io.WriteString(w, `{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}`)
	})
	if err := f.Send(context.Background(), "tok", nil); !errors.Is(err, ErrUnregistered) {
		t.Fatalf("err = %v", err)
	}
}

func TestFCM_Send_ServerErrorIsNotUnregistered(t *testing.T) {
	f, _ := newFCM(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	if err := f.Send(context.Background(), "tok", nil); err == nil || errors.Is(err, ErrUnregistered) {
		t.Fatalf("err = %v", err)
	}
}

func TestNew_RejectsNonKey(t *testing.T) {
	if _, err := New([]byte(`{"project_id":"p"}`)); err == nil {
		t.Fatal("accepted a file without a key")
	}
}
