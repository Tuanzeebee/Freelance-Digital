package tools

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Tuanzeebee/Freelance-Digital/services/mcp-server/internal/gateway"
)

// createDraft turns one of the user's Prova AI results into a draft (ADR-060 §9.3). The receipt
// and output come from billing over the user's own token, never from the model: the model only
// picks which generation.
// note, when set, adds facts from the AI output to the result (the asset tool's price hint).
func (d Deps) createDraft(ctx context.Context, req *mcp.CallToolRequest, genID, action, path string, note func(output string, out Out)) (*mcp.CallToolResult, Out, error) {
	genID, err := uuidArg("generation_id", genID)
	if err != nil {
		return nil, nil, err
	}
	var g struct {
		Action  string `json:"action"`
		Status  string `json:"status"`
		Output  string `json:"output"`
		Receipt string `json:"receipt"`
	}
	if err := d.call(ctx, req, http.MethodGet, "/billing/ai/generations/"+pathEscape(genID), nil, &g); err != nil {
		return nil, nil, err
	}
	switch {
	case g.Action != action:
		return nil, nil, fmt.Errorf("Kết quả AI này không phải %s. / This AI result is not a %s run.", action, action)
	case g.Status == "pending":
		return nil, nil, errors.New("AI chưa chạy xong, gọi lại get_ai_generation sau vài giây. / Still running: poll get_ai_generation.")
	case g.Status != "succeeded":
		return nil, nil, errors.New("Lượt AI này không thành công (Credit đã được hoàn), không tạo được bản nháp. / The run failed (refunded); no draft.")
	case g.Receipt == "":
		return nil, nil, errors.New("Kết quả AI đã quá 24 giờ nên không còn tạo được bản nháp: chạy lại AI. / The result is older than 24 hours: run the AI again.")
	}
	var r Out
	err = d.call(ctx, req, http.MethodPost, path, map[string]string{"receipt": g.Receipt, "output": g.Output}, &r)
	var ge *gateway.Error
	if errors.As(err, &ge) && ge.Code == "DRAFT_ALREADY_EXISTS" && len(ge.Data) > 0 {
		var existing Out
		if json.Unmarshal(ge.Data, &existing) == nil {
			existing["already_existed"] = true
			return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: fmt.Sprintf(
				"Kết quả AI này đã tạo bản nháp trước đó (%v). Xem tại %v / This result already made a draft: %v",
				existing["status"], existing["url"], existing["url"])}}}, existing, nil
		}
	}
	if err != nil {
		return nil, nil, err
	}
	if note != nil {
		note(g.Output, r)
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: fmt.Sprintf(
		"Đã tạo bản nháp, chưa đăng. Người dùng xem lại, sửa và tự đăng trên Prova: %v / Draft created, not published. Review and publish on Prova: %v",
		r["url"], r["url"])}}}, r, nil
}

func registerDrafts(s *mcp.Server, d Deps) {
	mcp.AddTool(s, &mcp.Tool{Name: "create_job_draft", Annotations: writeOnce,
		Description: "Create a job DRAFT from a succeeded job_import Prova AI run (pass its generation_id). " +
			"It is never published: the user reviews, edits and publishes it on Prova Web at the returned url. " +
			"One draft per AI run; calling again returns the same draft. Fields the document did not state stay empty."},
		func(ctx context.Context, req *mcp.CallToolRequest, in generationIn) (*mcp.CallToolResult, Out, error) {
			return d.createDraft(ctx, req, in.GenerationID, "job_import", "/me/jobs/drafts/from-generation", nil)
		})

	mcp.AddTool(s, &mcp.Tool{Name: "create_asset_draft", Annotations: writeOnce,
		Description: "Create a digital asset DRAFT (no file yet) from a succeeded asset_draft_fill Prova AI run (pass its " +
			"generation_id). The seller adds the .zip, reviews and lists it on Prova Web at the returned url; it is never " +
			"published here. Needs a wallet linked on Prova. The suggested price is only shown, never stored: an asset is " +
			"priced on Prova after on-chain registration. One draft per AI run."},
		func(ctx context.Context, req *mcp.CallToolRequest, in generationIn) (*mcp.CallToolResult, Out, error) {
			res, out, err := d.createDraft(ctx, req, in.GenerationID, "asset_draft_fill", "/me/assets/drafts/from-generation", priceHint)
			if isCode(err, "WALLET_REQUIRED") {
				return nil, nil, fmt.Errorf("Cần liên kết ví trên Prova trước khi tạo tài sản: mở %s, vào Ví và liên kết, rồi gọi lại. / Link a wallet on Prova first, then retry.", d.WebBaseURL)
			}
			return res, out, err
		})
}

// priceHint shows the AI's price (stated in the text) or the pricing baseline, labelled as not stored.
func priceHint(output string, out Out) {
	var o struct {
		Price struct {
			Value *int64 `json:"value"`
		} `json:"suggested_price_vnd"`
		Ref *struct {
			Value int64 `json:"value"`
			Low   int64 `json:"low"`
			High  int64 `json:"high"`
		} `json:"reference_price_vnd"`
	}
	if json.Unmarshal([]byte(output), &o) != nil {
		return
	}
	switch {
	case o.Price.Value != nil:
		out["suggested_price_vnd"] = *o.Price.Value
	case o.Ref != nil:
		out["reference_price_vnd"] = map[string]int64{"value": o.Ref.Value, "low": o.Ref.Low, "high": o.Ref.High}
	default:
		return
	}
	out["price_note"] = "Chỉ để tham khảo, không lưu vào bản nháp; giá đặt trên Prova sau khi đăng ký on-chain. / For reference only, not stored."
}
