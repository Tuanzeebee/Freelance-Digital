package handler

import (
	"context"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

type fileStore struct {
	usecase.ChatStore
	a entity.ChatAttachment
}

func (s fileStore) ChatAttachment(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (*entity.ChatAttachment, error) {
	a := s.a
	return &a, nil
}

type fileBlob struct{ data []byte }

func (fileBlob) PresignPut(context.Context, string, string, time.Duration) (string, error) { return "", nil }
func (b fileBlob) Get(context.Context, string, string, int64) ([]byte, error)            { return b.data, nil }
func (fileBlob) Put(context.Context, string, string, []byte) error                       { return nil }
func (fileBlob) Remove(context.Context, string, string) error                            { return nil }

type cleanScan struct{}

func (cleanScan) Scan(context.Context, io.Reader) (filescan.Result, error) { return filescan.Result{}, nil }

func fileApp(a entity.ChatAttachment, data []byte, enabled bool) *fiber.App {
	app := fiber.New()
	auth := func(c *fiber.Ctx) error { c.Locals(goauth.LocalAccountID, uuid.New()); return c.Next() }
	uc := usecase.NewChatUsecase(fileStore{a: a}, nil)
	if enabled {
		uc.WithAttachments(fileBlob{data}, cleanScan{}, usecase.AttachmentConfig{Bucket: "b", StagingBucket: "s", MaxBytes: 1 << 20, UploadTTL: time.Minute})
	}
	RegisterChat(app, auth, uc)
	return app
}

func TestChatAttachmentContent_Headers_SafeDownload(t *testing.T) {
	for _, c := range []struct{ mime, name, disposition string }{
		{"image/png", "ảnh \"x\".png", "inline"},
		{"application/pdf", "hợp đồng.pdf", "attachment"},
		{"application/zip", "src.zip", "attachment"},
	} {
		a := entity.ChatAttachment{ID: uuid.New(), FileName: c.name, MIME: c.mime, Status: "ready", SizeBytes: 3}
		res, err := fileApp(a, []byte("abc"), true).Test(httptest.NewRequest("GET", "/api/v1/chat/conversations/"+uuid.NewString()+"/attachments/"+a.ID.String()+"/content", nil))
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		cd := res.Header.Get("Content-Disposition")
		if res.StatusCode != 200 || string(body) != "abc" || res.Header.Get("Content-Type") != c.mime || res.Header.Get("X-Content-Type-Options") != "nosniff" ||
			!strings.HasPrefix(cd, c.disposition+";") || strings.Count(cd, `"`) != 2 || !strings.Contains(res.Header.Get("Cache-Control"), "no-store") {
			t.Fatalf("%s: %d %q %q", c.mime, res.StatusCode, res.Header.Get("Content-Type"), cd)
		}
	}
}

func TestChatAttachment_Routes_ErrorStatus(t *testing.T) {
	conv := "/api/v1/chat/conversations/" + uuid.NewString()
	pending := entity.ChatAttachment{ID: uuid.New(), Status: "pending"}
	for _, c := range []struct {
		enabled      bool
		method, path string
		body         string
		status       int
	}{
		{false, "POST", conv + "/attachments", `{"file_name":"a.png","size":1,"sha256":"00"}`, 503},
		{true, "POST", conv + "/attachments", `{"file_name":"a.exe","size":1,"sha256":"` + strings.Repeat("0", 64) + `"}`, 400},
		{true, "POST", conv + "/attachments/bad/complete", ``, 400},
		{true, "GET", conv + "/attachments/" + pending.ID.String() + "/content", ``, 404},
	} {
		req := httptest.NewRequest(c.method, c.path, strings.NewReader(c.body))
		req.Header.Set("Content-Type", "application/json")
		res, err := fileApp(pending, nil, c.enabled).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != c.status {
			t.Fatalf("%s %s: got %d want %d", c.method, c.path, res.StatusCode, c.status)
		}
	}
}

func TestASCIIName_StripsQuotesAndNonASCII(t *testing.T) {
	if got := asciiName("a\"b\\c\nđ.pdf"); got != "a_b_c__.pdf" {
		t.Fatal(got)
	}
}

func TestChatCallRoutes_DisabledOrBadInput_Status(t *testing.T) {
	conv := "/api/v1/chat/conversations/" + uuid.NewString()
	app := fiber.New()
	auth := func(c *fiber.Ctx) error { c.Locals(goauth.LocalAccountID, uuid.New()); return c.Next() }
	RegisterChat(app, auth, usecase.NewChatUsecase(fileStore{}, nil))
	for _, c := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "/api/v1/chat/calls/ice-servers", ``, 503},
		{"POST", conv + "/calls", `{"media":"audio","sdp":"v=0"}`, 503},
		{"POST", conv + "/calls/bad/answer", `{"sdp":"v=0"}`, 400},
		{"POST", conv + "/calls/bad/end", ``, 400},
	} {
		req := httptest.NewRequest(c.method, c.path, strings.NewReader(c.body))
		req.Header.Set("Content-Type", "application/json")
		res, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != c.status {
			t.Fatalf("%s %s: got %d want %d", c.method, c.path, res.StatusCode, c.status)
		}
	}
}
