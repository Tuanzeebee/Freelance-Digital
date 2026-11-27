package tools

import (
	"context"
	"encoding/base64"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Out is a tool's structured result: the service's data as JSON.
type Out = map[string]any

type searchFreelancersIn struct {
	Query  string   `json:"query" jsonschema:"what the client needs, in Vietnamese or English (title and details)"`
	Skills []string `json:"skills,omitempty" jsonschema:"required skills, at most 15"`
	Level  string   `json:"level,omitempty" jsonschema:"beginner, intermediate or expert"`
	TopK   int      `json:"top_k,omitempty" jsonschema:"how many freelancers to return, 1 to 20 (default 5)"`
}

type searchJobsIn struct {
	Query       string   `json:"query,omitempty" jsonschema:"words to search in open jobs"`
	Category    string   `json:"category,omitempty" jsonschema:"design, programming, blockchain, writing, marketing or music"`
	Skills      []string `json:"skills,omitempty" jsonschema:"skills the job should need"`
	UseMySkills bool     `json:"use_my_skills,omitempty" jsonschema:"also filter by the skills on the user's own Prova profile"`
	Cursor      string   `json:"cursor,omitempty" jsonschema:"next_cursor from a previous page"`
}

type jobIn struct {
	JobID string `json:"job_id" jsonschema:"the job id"`
}

type freelancerIn struct {
	Username string `json:"username" jsonschema:"the freelancer's Prova username"`
}

type extractIn struct {
	FileBase64 string `json:"file_base64" jsonschema:"the document (.docx .xlsx .txt .csv), base64, at most 4 MB"`
	FileName   string `json:"file_name" jsonschema:"the file name, e.g. brief.docx"`
}

func registerSearch(s *mcp.Server, d Deps) {
	mcp.AddTool(s, &mcp.Tool{Name: "search_freelancers", Annotations: readOnly,
		Description: "Find Prova freelancers who fit a need (Prova's matching AI, free). Returns ranked freelancers with matched skills."},
		func(ctx context.Context, req *mcp.CallToolRequest, in searchFreelancersIn) (*mcp.CallToolResult, Out, error) {
			q := strings.TrimSpace(in.Query)
			if q == "" {
				return nil, nil, errors.New("query is required")
			}
			top := in.TopK
			if top <= 0 {
				top = 5
			}
			if top > 20 {
				top = 20
			}
			title := []rune(q)
			if len(title) > 120 {
				title = title[:120]
			}
			body := map[string]any{"title": string(title), "description": q, "required_skills": in.Skills, "top_k": top}
			if in.Level != "" {
				body["experience_level"] = in.Level
			}
			out, err := d.json(ctx, req, http.MethodPost, "/matching/match", body)
			return nil, out, err
		})

	mcp.AddTool(s, &mcp.Tool{Name: "search_jobs", Annotations: readOnly,
		Description: "Search open jobs on Prova. Set use_my_skills to match the user's own profile skills."},
		func(ctx context.Context, req *mcp.CallToolRequest, in searchJobsIn) (*mcp.CallToolResult, Out, error) {
			skills := append([]string{}, in.Skills...)
			if in.UseMySkills {
				var me struct {
					Skills []struct {
						Name string `json:"name"`
					} `json:"skills"`
				}
				if err := d.call(ctx, req, http.MethodGet, "/profiles/me", nil, &me); err != nil {
					return nil, nil, err
				}
				for _, sk := range me.Skills {
					skills = append(skills, sk.Name)
				}
			}
			v := url.Values{}
			if in.Query != "" {
				v.Set("q", in.Query)
			}
			if in.Category != "" {
				v.Set("category", in.Category)
			}
			if len(skills) > 0 {
				v.Set("skills", strings.Join(skills, ","))
			}
			if in.Cursor != "" {
				v.Set("cursor", in.Cursor)
			}
			path := "/jobs"
			if len(v) > 0 {
				path += "?" + v.Encode()
			}
			out, err := d.json(ctx, req, http.MethodGet, path, nil)
			return nil, out, err
		})

	mcp.AddTool(s, &mcp.Tool{Name: "get_job", Annotations: readOnly, Description: "Read one open job on Prova."},
		func(ctx context.Context, req *mcp.CallToolRequest, in jobIn) (*mcp.CallToolResult, Out, error) {
			id, err := uuidArg("job_id", in.JobID)
			if err != nil {
				return nil, nil, err
			}
			out, err := d.json(ctx, req, http.MethodGet, "/jobs/"+pathEscape(id), nil)
			return nil, out, err
		})

	mcp.AddTool(s, &mcp.Tool{Name: "get_freelancer", Annotations: readOnly, Description: "Read a freelancer's public Prova profile."},
		func(ctx context.Context, req *mcp.CallToolRequest, in freelancerIn) (*mcp.CallToolResult, Out, error) {
			if !usernameArgOK(in.Username) {
				return nil, nil, errors.New("username must be a Prova username")
			}
			out, err := d.json(ctx, req, http.MethodGet, "/profiles/"+pathEscape(in.Username), nil)
			return nil, out, err
		})

	mcp.AddTool(s, &mcp.Tool{Name: "extract_document_text", Annotations: readOnly,
		Description: "Read the text of a job brief (.docx, .xlsx, .txt, .csv) for a later Prova AI run. Free; nothing is stored."},
		func(ctx context.Context, req *mcp.CallToolRequest, in extractIn) (*mcp.CallToolResult, Out, error) {
			data, err := base64.StdEncoding.DecodeString(strings.TrimSpace(in.FileBase64))
			if err != nil || len(data) == 0 {
				return nil, nil, errors.New("file_base64 must be the document encoded in base64")
			}
			if len(data) > 4_000_000 {
				return nil, nil, errors.New("the document is over 4 MB")
			}
			tok, err := token(req)
			if err != nil {
				return nil, nil, err
			}
			name := in.FileName
			if name == "" {
				name = "document"
			}
			var raw any
			err = readable(d.GW.Upload(ctx, tok, "/ai/job-import/extract", name, data, &raw), d.WebBaseURL)
			return nil, asOut(raw), err
		})
}

func registerCredits(s *mcp.Server, d Deps) {
	type empty struct{}
	type pageIn struct {
		Page int `json:"page,omitempty" jsonschema:"page number, from 1"`
	}
	mcp.AddTool(s, &mcp.Tool{Name: "get_credit_balance", Annotations: readOnly,
		Description: "The user's Prova plan and AI Credit balance."},
		func(ctx context.Context, req *mcp.CallToolRequest, _ empty) (*mcp.CallToolResult, Out, error) {
			out, err := d.json(ctx, req, http.MethodGet, "/billing/me", nil)
			return nil, out, err
		})
	mcp.AddTool(s, &mcp.Tool{Name: "list_credit_transactions", Annotations: readOnly,
		Description: "The user's AI Credit history (holds, charges, refunds, grants)."},
		func(ctx context.Context, req *mcp.CallToolRequest, in pageIn) (*mcp.CallToolResult, Out, error) {
			path := "/billing/credits/transactions"
			if in.Page > 1 {
				path += "?page=" + strconv.Itoa(in.Page)
			}
			out, err := d.json(ctx, req, http.MethodGet, path, nil)
			return nil, out, err
		})
}
