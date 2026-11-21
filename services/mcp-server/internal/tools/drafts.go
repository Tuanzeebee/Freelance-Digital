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
func (d Deps) createDraft(ctx context.Context, req *mcp.CallToolRequest, genID, action, path string) (*mcp.CallToolResult, Out, error) {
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
	err := d.call(ctx, req, http.MethodPost, path, map[string]string{"receipt": g.Receipt, "output": g.Output}, &r)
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
			return d.createDraft(ctx, req, in.GenerationID, "job_import", "/me/jobs/drafts/from-generation")
		})
}
