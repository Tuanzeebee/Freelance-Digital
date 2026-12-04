package usecase

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"strings"
	"testing"
)

// plantedSecrets are written into every field the projection must drop.
var plantedSecrets = []string{
	"sk-live-PARAM-0001", "Bearer CRED-0002", "postgres://u:PW-0003@db/x", "PIN-DATA-0004", "STATIC-0005",
	"WEBHOOK-0006", "NOTE-SECRET-0007", "META-INSTANCE-0008", "AKIA-0009-AWS", "slack-xoxb-0010",
	"ghp_TOKEN_0011", "NAME-TAIL-SECRET-0012",
}

func secretWorkflow() []byte {
	s := plantedSecrets
	doc := map[string]any{
		"name": "Lead flow",
		"nodes": []any{
			map[string]any{"id": "a1", "name": "Webhook", "type": "n8n-nodes-base.webhook", "typeVersion": 2, "position": []float64{100, 200},
				"parameters": map[string]any{"path": s[0], "authentication": s[8]}, "webhookId": s[5], "notes": s[6]},
			map[string]any{"id": "b2", "name": "Postgres", "type": "n8n-nodes-base.postgres", "position": []float64{400, 200},
				"credentials": map[string]any{"postgres": map[string]any{"id": "7", "name": s[2]}}, "parameters": map[string]any{"query": s[1]}},
			map[string]any{"id": "c3", "name": strings.Repeat("Slack message ", 5) + s[11], "type": "n8n-nodes-base.slack", "position": []float64{700, 200},
				"parameters": map[string]any{"token": s[9], "extra": map[string]any{"gh": s[10]}}},
		},
		"connections": map[string]any{
			"Webhook":  map[string]any{"main": []any{[]any{map[string]any{"node": "Postgres", "type": "main", "index": 0}}}},
			"Postgres": map[string]any{"main": []any{[]any{map[string]any{"node": strings.Repeat("Slack message ", 5) + s[11], "type": "main", "index": 0}}}},
		},
		"pinData":    map[string]any{"Webhook": []any{map[string]any{"json": map[string]any{"v": s[3]}}}},
		"staticData": map[string]any{"node:Webhook": s[4]},
		"meta":       map[string]any{"instanceId": s[7]},
	}
	b, _ := json.Marshal(doc)
	return b
}

func TestProjectWorkflow_SecretsNeverAppear(t *testing.T) {
	var logs bytes.Buffer
	log.SetOutput(&logs)
	defer log.SetOutput(os.Stderr)
	g, err := ProjectWorkflow(secretWorkflow())
	if err != nil {
		t.Fatal(err)
	}
	if len(g.Nodes) != 3 || len(g.Edges) != 2 || g.Edges[0] != (GraphEdge{From: "a1", To: "b2"}) || g.Edges[1] != (GraphEdge{From: "b2", To: "c3"}) {
		t.Fatalf("%+v", g)
	}
	if g.Nodes[0].Type != "n8n-nodes-base.webhook" || g.Nodes[0].X != 100 || g.Nodes[0].Y != 200 || len([]rune(g.Nodes[2].Name)) > 60 {
		t.Fatalf("%+v", g.Nodes)
	}
	for _, mode := range []string{"names", "generic"} {
		out, _ := json.Marshal(g.WithLabels(mode))
		for _, s := range plantedSecrets {
			if bytes.Contains(out, []byte(s)) || strings.Contains(logs.String(), s) {
				t.Errorf("%s: secret %q leaked", mode, s)
			}
		}
	}
}

func TestGraph_GenericLabels_NoNameLeft(t *testing.T) {
	g, _ := ProjectWorkflow(secretWorkflow())
	out, _ := json.Marshal(g.WithLabels("generic"))
	for _, name := range []string{"Webhook", "Postgres", "Slack"} {
		if bytes.Contains(out, []byte(`"name":"`+name)) {
			t.Fatalf("name %q left in %s", name, out)
		}
	}
	gen := g.WithLabels("generic")
	if gen.Nodes[0].Name != "Step 1" || gen.Nodes[2].Name != "Step 3" || g.Nodes[0].Name != "Webhook" {
		t.Fatalf("generic %+v, original %+v", gen.Nodes, g.Nodes)
	}
}

func workflowOf(nodes, edges int) []byte {
	var ns []any
	conns := map[string]any{}
	for i := 0; i < nodes; i++ {
		ns = append(ns, map[string]any{"id": fmt.Sprint("n", i), "name": fmt.Sprint("Node ", i), "type": "n8n-nodes-base.set", "position": []float64{float64(i), 0}})
	}
	var targets []any
	for i := 0; i < edges; i++ {
		targets = append(targets, map[string]any{"node": fmt.Sprint("Node ", i%nodes), "type": "main", "index": 0})
	}
	conns["Node 0"] = map[string]any{"main": []any{targets}}
	b, _ := json.Marshal(map[string]any{"nodes": ns, "connections": conns})
	return b
}

func TestProjectWorkflow_Limits(t *testing.T) {
	if _, err := ProjectWorkflow(workflowOf(300, 10)); err != nil {
		t.Fatalf("300 nodes: %v", err)
	}
	if _, err := ProjectWorkflow(workflowOf(301, 10)); !errors.Is(err, ErrWorkflowTooLarge) {
		t.Fatalf("301 nodes: %v", err)
	}
	if _, err := ProjectWorkflow(workflowOf(2, 1001)); !errors.Is(err, ErrWorkflowTooLarge) {
		t.Fatalf("1001 edges: %v", err)
	}
	big := append(workflowOf(1, 0)[:0:0], []byte(`{"nodes":[],"connections":{},"pad":"`+strings.Repeat("x", 2<<20)+`"}`)...)
	if _, err := ProjectWorkflow(big); !errors.Is(err, ErrWorkflowTooLarge) {
		t.Fatalf("over 2 MB: %v", err)
	}
}

func TestProjectWorkflow_Invalid(t *testing.T) {
	for name, raw := range map[string]string{
		"not json":        `{"nodes": [`,
		"not utf8":        "{\"nodes\":[],\"connections\":{},\"x\":\"\xff\xfe\"}",
		"no connections":  `{"nodes":[]}`,
		"no nodes":        `{"connections":{}}`,
		"nodes not array": `{"nodes":{},"connections":{}}`,
		"array":           `[]`,
		"bad type":        `{"nodes":[{"id":"a","name":"x","type":"<script>alert(1)</script>","position":[0,0]}],"connections":{}}`,
		"empty type":      `{"nodes":[{"id":"a","name":"x","type":"","position":[0,0]}],"connections":{}}`,
	} {
		if _, err := ProjectWorkflow([]byte(raw)); !errors.Is(err, ErrWorkflowInvalid) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestProjectWorkflow_BidiAndControlStripped(t *testing.T) {
	raw := `{"nodes":[{"id":"a","name":"Pay‮li\u0007ve⁦‏","type":"n8n-nodes-base.set","position":[1,2]}],"connections":{}}`
	g, err := ProjectWorkflow([]byte(raw))
	if err != nil {
		t.Fatal(err)
	}
	if g.Nodes[0].Name != "Paylive" {
		t.Fatalf("%q", g.Nodes[0].Name)
	}
}

func TestProjectWorkflow_DanglingEdgeDroppedAndIDsSafe(t *testing.T) {
	raw := `{"nodes":[{"id":"x y<z>","name":"A","type":"n8n-nodes-base.set","position":[0,0]},{"name":"B","type":"n8n-nodes-base.set","position":["a",1e309]}],
	  "connections":{"A":{"main":[[{"node":"B"},{"node":"Ghost"}]]},"Nobody":{"main":[[{"node":"A"}]]}}}`
	g, err := ProjectWorkflow([]byte(raw))
	if err != nil {
		t.Fatal(err)
	}
	if len(g.Edges) != 1 || g.Nodes[0].ID != "n1" || g.Nodes[1].ID != "n2" || g.Edges[0] != (GraphEdge{From: "n1", To: "n2"}) {
		t.Fatalf("%+v", g)
	}
	if g.Nodes[1].X != 0 || g.Nodes[1].Y != 0 {
		t.Fatalf("bad position kept: %+v", g.Nodes[1])
	}
}
