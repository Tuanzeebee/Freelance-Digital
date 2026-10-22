package handler

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Task board routes (plan 2026-10-21-dot2-phan-b, T5). Decided before any usecase runs, so no DB.

func boardRoutes(id string) []struct{ method, path string } {
	b := "/api/v1/contracts/" + id + "/board"
	return []struct{ method, path string }{
		{"GET", b}, {"POST", b}, {"PUT", b + "/labels"},
		{"POST", b + "/columns"}, {"PUT", b + "/columns/" + id}, {"POST", b + "/columns/" + id + "/move"},
		{"POST", b + "/columns/" + id + "/done"}, {"DELETE", b + "/columns/" + id},
		{"POST", b + "/cards"}, {"PUT", b + "/cards/" + id}, {"POST", b + "/cards/" + id + "/move"},
		{"POST", b + "/cards/" + id + "/archive"}, {"POST", b + "/cards/" + id + "/restore"},
	}
}

func TestHandler_Board_Routes_StatusAndErrorCodes(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	id := uuid.NewString()
	hdr := signed(uuid.NewString(), "FREELANCER")
	for _, r := range boardRoutes(id) {
		if code, _ := do(t, app, r.method, r.path, `{}`, nil); code != 401 {
			t.Errorf("%s %s without identity: %d, want 401", r.method, r.path, code)
		}
	}
	// a malformed id is a 404, malformed JSON a 400
	if code, env := do(t, app, "GET", "/api/v1/contracts/nope/board", "", hdr); code != 404 || errCode(env) != "NOT_FOUND" {
		t.Errorf("bad contract id: %d %v", code, env)
	}
	if code, _ := do(t, app, "POST", "/api/v1/contracts/"+id+"/board/columns/nope/done", "", hdr); code != 404 {
		t.Errorf("bad column id: %d", code)
	}
	if code, _ := do(t, app, "POST", "/api/v1/contracts/"+id+"/board/cards/nope/archive", "", hdr); code != 404 {
		t.Errorf("bad card id: %d", code)
	}
	for _, r := range []struct{ method, path string }{{"POST", "/board"}, {"PUT", "/board/labels"}, {"POST", "/board/columns"},
		{"POST", "/board/cards"}, {"PUT", "/board/cards/" + id}, {"POST", "/board/cards/" + id + "/move"}} {
		if code, env := do(t, app, r.method, "/api/v1/contracts/"+id+r.path, `{`, hdr); code != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Errorf("%s %s bad JSON: %d %v", r.method, r.path, code, env)
		}
	}
	if code, env := do(t, app, "POST", "/api/v1/contracts/"+id+"/board/cards", `{"column_id":"x","title":"a"}`, hdr); code != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Errorf("bad column_id: %d %v", code, env)
	}
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{usecase.ErrBoardExists, 409, "BOARD_EXISTS"},
		{usecase.ErrBoardLocked, 409, "BOARD_LOCKED"},
		{usecase.ErrColumnNotEmpty, 409, "COLUMN_NOT_EMPTY"},
	} {
		status, env := do(t, failApp(fmt.Errorf("BoardUsecase.MoveCard: %w", tc.err)), "GET", "/", "", nil)
		if status != tc.status || errCode(env) != tc.code {
			t.Errorf("%v: got %d %v, want %d %s", tc.err, status, env, tc.status, tc.code)
		}
	}
}

func TestHandler_Board_WriteLimiterIsBoard(t *testing.T) {
	acct, id := uuid.NewString(), uuid.NewString()
	for _, r := range boardRoutes(id) {
		want, limit := "board:acct:"+acct, 120
		if r.method == "GET" {
			want = "read:acct:" + acct
		}
		lim := &denyAll{}
		req := httptest.NewRequest(r.method, r.path, strings.NewReader(`{}`))
		for k, v := range signed(acct, "FREELANCER") {
			req.Header.Set(k, v)
		}
		resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != 429 || lim.key != want || lim.limit != limit {
			t.Errorf("%s %s: %d key %q limit %d, want 429 %q %d", r.method, r.path, resp.StatusCode, lim.key, lim.limit, want, limit)
		}
	}
}

// PUT .../board/labels takes the colour names as a bare JSON object; the body parser must accept a map.
func TestHandler_Board_LabelsBody_ParsesAsAMap(t *testing.T) {
	app := fiber.New()
	var got map[string]string
	app.Put("/", func(c *fiber.Ctx) error {
		names := map[string]string{}
		if !parsed(c, &names) {
			return nil
		}
		got = names
		return c.SendStatus(200)
	})
	if code, _ := do(t, app, "PUT", "/", `{"red":"Gấp","blue":""}`, nil); code != 200 || got["red"] != "Gấp" || len(got) != 2 {
		t.Fatalf("labels body parsed as %v (status %d)", got, code)
	}
	if code, _ := do(t, app, "PUT", "/", `["red"]`, nil); code != 400 {
		t.Fatalf("an array is not a labels body: %d", code)
	}
}
