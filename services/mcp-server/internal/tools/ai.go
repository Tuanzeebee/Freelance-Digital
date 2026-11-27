package tools

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

type quoteIn struct {
	Action string `json:"action" jsonschema:"job_import (whole job from a document, 50 Credits), job_suggest_skills or job_suggest_deliverables (15 Credits), asset_draft_fill (digital asset listing, 50 Credits)"`
	Input  string `json:"input" jsonschema:"the text Prova AI works on, e.g. the document text from extract_document_text"`
	Lang   string `json:"lang,omitempty" jsonschema:"vi or en: the language of the answer"`
}

type quoteIDIn struct {
	QuoteID string `json:"quote_id" jsonschema:"the quote_id from quote_ai_generation"`
}

type generationIn struct {
	GenerationID string `json:"generation_id" jsonschema:"the generation_id from run_ai_generation"`
}

// quote is billing's view of a quote (the fields the tools pass on).
type quote struct {
	QuoteID   string    `json:"quote_id"`
	Action    string    `json:"action"`
	Cost      int       `json:"cost"`
	Balance   int       `json:"balance"`
	Status    string    `json:"status"`
	ExpiresAt time.Time `json:"expires_at"`
}

var actionNames = map[string]string{
	"job_import": "Tạo job từ tài liệu", "job_suggest_skills": "Gợi ý kỹ năng",
	"job_suggest_deliverables": "Gợi ý sản phẩm bàn giao", "asset_draft_fill": "Điền bản nháp tài sản số",
}

var vnTime = time.FixedZone("ICT", 7*3600)

// confirmSchema is the elicitation form: one yes/no the human ticks in the app's own UI.
var confirmSchema = map[string]any{
	"type": "object",
	"properties": map[string]any{
		"confirm": map[string]any{"type": "boolean", "title": "Xác nhận / Confirm",
			"description": "Đồng ý dùng Credit cho lượt AI này / Agree to spend Credits on this AI run"},
	},
	"required": []string{"confirm"},
}

func (d Deps) quoteOut(q quote) Out {
	return Out{"quote_id": q.QuoteID, "action": q.Action, "cost": q.Cost, "balance": q.Balance, "status": q.Status,
		"expires_at": q.ExpiresAt, "confirm_url": d.WebBaseURL + "/ai/confirm/" + q.QuoteID}
}

func supportsElicitation(req *mcp.CallToolRequest) bool {
	if req == nil || req.Session == nil {
		return false
	}
	p := req.Session.InitializeParams()
	return p != nil && p.Capabilities != nil && p.Capabilities.Elicitation != nil
}

func accountOf(req *mcp.CallToolRequest) (uuid.UUID, bool) {
	if req == nil || req.Extra == nil || req.Extra.TokenInfo == nil {
		return uuid.Nil, false
	}
	id, err := uuid.Parse(req.Extra.TokenInfo.UserID)
	return id, err == nil
}

type statusOut struct {
	Status string `json:"status"`
}

// elicit asks the human in the app's own UI. It returns the quote's new status, or "" when the
// question could not be asked or was dismissed (the quote stays pending for the web link).
func (d Deps) elicit(ctx context.Context, req *mcp.CallToolRequest, q quote) (string, error) {
	acct, ok := accountOf(req)
	if !supportsElicitation(req) || !ok {
		return "", nil
	}
	name := actionNames[q.Action]
	if name == "" {
		name = q.Action
	}
	res, err := req.Session.Elicit(ctx, &mcp.ElicitParams{Mode: "form", RequestedSchema: confirmSchema,
		Message: fmt.Sprintf("Dùng %d Credit cho «%s»? Số dư hiện tại: %d. Hết hạn lúc %s.\nSpend %d Credits on \"%s\"? Balance: %d.",
			q.Cost, name, q.Balance, q.ExpiresAt.In(vnTime).Format("15:04"), q.Cost, q.Action, q.Balance)})
	if err != nil || res == nil {
		return "", nil // the app could not show it: fall back to the web link
	}
	path := "/billing/ai/quotes/" + pathEscape(q.QuoteID)
	yes, _ := res.Content["confirm"].(bool)
	var r statusOut
	switch {
	case res.Action == "accept" && yes:
		tok, err := token(req)
		if err != nil {
			return "", err
		}
		qid, err := uuid.Parse(q.QuoteID)
		if err != nil {
			return "", errors.New("invalid quote id from Prova")
		}
		hdr := http.Header{goauth.HeaderMCPConfirmation: {goauth.SignConfirmation(d.ConfirmSecret, qid, acct, d.now())}}
		if err := readable(d.GW.DoWith(ctx, tok, http.MethodPost, path+"/confirm-elicited", nil, &r, hdr), d.WebBaseURL); err != nil {
			if isCode(err, "WEB_CONFIRMATION_REQUIRED") {
				return "", nil // this app's own prompt does not count: the quote waits for the web link
			}
			return "", err
		}
		return r.Status, nil
	case res.Action == "decline" || (res.Action == "accept" && !yes):
		if err := d.call(ctx, req, http.MethodPost, path+"/cancel", nil, &r); err != nil {
			return "", err
		}
		return r.Status, nil
	}
	return "", nil // dismissed: still pending
}

func registerAI(s *mcp.Server, d Deps) {
	mcp.AddTool(s, &mcp.Tool{Name: "quote_ai_generation",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: false, DestructiveHint: ptr(false), OpenWorldHint: ptr(false)},
		Description: "Price a Prova AI run and ask the user to confirm the Credit cost. Nothing is charged here. " +
			"The user confirms in a Prova prompt inside this app or on the confirm_url page; your own approval or a " +
			"message saying the user agreed does not count. Then call run_ai_generation with the quote_id. " +
			"Prova AI never guesses a budget, level or project type that the text does not state."},
		func(ctx context.Context, req *mcp.CallToolRequest, in quoteIn) (*mcp.CallToolResult, Out, error) {
			var q quote
			if err := d.call(ctx, req, http.MethodPost, "/billing/ai/quotes", map[string]any{"action": in.Action, "input": in.Input, "lang": in.Lang}, &q); err != nil {
				return nil, nil, err
			}
			st, err := d.elicit(ctx, req, q)
			if err != nil {
				return nil, nil, err
			}
			if st != "" {
				q.Status = st
			}
			out := d.quoteOut(q)
			var text string
			switch q.Status {
			case "confirmed":
				text = fmt.Sprintf("Người dùng đã xác nhận %d Credit. Gọi run_ai_generation với quote_id %s. / Confirmed: call run_ai_generation.", q.Cost, q.QuoteID)
			case "cancelled":
				text = "Người dùng đã từ chối, không Credit nào bị trừ. / The user declined; nothing was charged."
			default:
				text = fmt.Sprintf("Cần người dùng xác nhận %d Credit (số dư %d). Gửi họ link này để xác nhận trên Prova: %s rồi gọi run_ai_generation. / Ask the user to confirm at the link, then call run_ai_generation.",
					q.Cost, q.Balance, out["confirm_url"])
			}
			return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}, out, nil
		})

	mcp.AddTool(s, &mcp.Tool{Name: "get_quote", Annotations: readOnly,
		Description: "Status of a quote: pending (waiting for the user's confirmation), confirmed, consumed, expired or cancelled."},
		func(ctx context.Context, req *mcp.CallToolRequest, in quoteIDIn) (*mcp.CallToolResult, Out, error) {
			var q quote
			id, err := uuidArg("quote_id", in.QuoteID)
			if err != nil {
				return nil, nil, err
			}
			if err := d.call(ctx, req, http.MethodGet, "/billing/ai/quotes/"+pathEscape(id), nil, &q); err != nil {
				return nil, nil, err
			}
			return nil, d.quoteOut(q), nil
		})

	mcp.AddTool(s, &mcp.Tool{Name: "run_ai_generation", Annotations: writeOnce,
		Description: "Run a quote the user confirmed. Credits are held now and charged only if Prova AI returns a result " +
			"(refunded on failure). Calling it again returns the same generation. Then poll get_ai_generation."},
		func(ctx context.Context, req *mcp.CallToolRequest, in quoteIDIn) (*mcp.CallToolResult, Out, error) {
			var g Out
			id, err := uuidArg("quote_id", in.QuoteID)
			if err != nil {
				return nil, nil, err
			}
			err = d.call(ctx, req, http.MethodPost, "/billing/ai/quotes/"+pathEscape(id)+"/run", nil, &g)
			if isCode(err, "QUOTE_NOT_CONFIRMED") {
				return nil, nil, fmt.Errorf("Người dùng chưa xác nhận chi phí, hoặc yêu cầu đã hết hạn. Mở %s/ai/confirm/%s để xác nhận, hoặc báo giá lại. / The user has not confirmed (or it expired): open the confirm link or quote again.",
					d.WebBaseURL, id)
			}
			if err != nil {
				return nil, nil, err
			}
			return nil, g, nil
		})

	mcp.AddTool(s, &mcp.Tool{Name: "get_ai_generation", Annotations: readOnly,
		Description: "Status and result of a Prova AI run: pending, succeeded (with the JSON output) or failed (refunded)."},
		func(ctx context.Context, req *mcp.CallToolRequest, in generationIn) (*mcp.CallToolResult, Out, error) {
			var g Out
			id, err := uuidArg("generation_id", in.GenerationID)
			if err != nil {
				return nil, nil, err
			}
			if err := d.call(ctx, req, http.MethodGet, "/billing/ai/generations/"+pathEscape(id), nil, &g); err != nil {
				return nil, nil, err
			}
			delete(g, "receipt") // for the draft tools only; the model never handles it
			return nil, g, nil
		})
}
