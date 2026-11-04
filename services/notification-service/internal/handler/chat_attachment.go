package handler

import (
	"net/url"
	"strconv"
	"strings"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// inlineMIME are the types a browser may show in place (images only); everything else downloads.
var inlineMIME = map[string]bool{"image/png": true, "image/jpeg": true, "image/webp": true}

// registerChatAttachments adds the file routes under /api/v1/chat/conversations/:id (ADR-034).
func registerChatAttachments(api fiber.Router, uc *usecase.ChatUsecase) {
	api.Post("/conversations/:id/attachments", func(c *fiber.Ctx) error {
		var req struct {
			FileName string `json:"file_name"`
			Size     int64  `json:"size"`
			SHA256   string `json:"sha256"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid attachment")
		}
		out, err := uc.StartAttachment(c.UserContext(), account(c), chatID(c), req.FileName, req.Size, req.SHA256)
		if err != nil {
			return chatFail(c, err)
		}
		return success(c, 201, out)
	})
	api.Post("/conversations/:id/attachments/:aid/complete", func(c *fiber.Ctx) error {
		aid, err := uuid.Parse(c.Params("aid"))
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid attachment id")
		}
		out, err := uc.CompleteAttachment(c.UserContext(), account(c), chatID(c), aid)
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Get("/conversations/:id/attachments/:aid/content", func(c *fiber.Ctx) error {
		aid, err := uuid.Parse(c.Params("aid"))
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid attachment id")
		}
		a, data, err := uc.AttachmentContent(c.UserContext(), account(c), chatID(c), aid)
		if err != nil {
			return chatFail(c, err)
		}
		disposition := "attachment"
		if inlineMIME[a.MIME] {
			disposition = "inline"
		}
		// The sniffed type, never guessed by the browser; a private, uncached download.
		c.Set(fiber.HeaderContentType, a.MIME)
		c.Set(fiber.HeaderContentDisposition, disposition+`; filename="`+asciiName(a.FileName)+`"; filename*=UTF-8''`+url.PathEscape(a.FileName))
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("Content-Security-Policy", "default-src 'none'; img-src 'self'; sandbox")
		c.Set(fiber.HeaderCacheControl, "private, no-store")
		c.Set(fiber.HeaderContentLength, strconv.Itoa(len(data)))
		return c.Status(200).Send(data)
	})
}

// asciiName is the legacy filename= fallback: printable ASCII only, no quotes or backslashes.
func asciiName(s string) string {
	return strings.Map(func(r rune) rune {
		if r < 0x20 || r > 0x7e || r == '"' || r == '\\' {
			return '_'
		}
		return r
	}, s)
}
