package usecase

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

var (
	// ErrWorkflowInvalid: not UTF-8 JSON with n8n's nodes[] and connections{} (spec §8).
	ErrWorkflowInvalid = errors.New("not an n8n workflow")
	// ErrWorkflowTooLarge: over 2 MB, 300 nodes or 1,000 edges.
	ErrWorkflowTooLarge = errors.New("workflow too large")
)

const (
	maxWorkflowNodes = 300
	maxWorkflowEdges = 1000
	maxNodeNameRunes = 60
	maxPosition      = 1e6
)

var (
	nodeTypeRe = regexp.MustCompile(`^[A-Za-z0-9@/._-]{1,80}$`)
	nodeIDRe   = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

// Graph is the public projection of an n8n workflow: node id, name, type, position and the
// links between nodes, nothing else (D-17 C-6).
type Graph struct {
	Nodes []GraphNode `json:"nodes"`
	Edges []GraphEdge `json:"edges"`
}

// GraphNode is one node of the projection.
type GraphNode struct {
	ID   string  `json:"id"`
	Name string  `json:"name"`
	Type string  `json:"type"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
}

// GraphEdge links two node ids.
type GraphEdge struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// n8nDoc decodes only the fields the projection keeps. Everything else (parameters,
// credentials, pinData, staticData, webhookId, notes, meta) is never read into memory as data.
type n8nDoc struct {
	Nodes       *[]n8nNode                                  `json:"nodes"`
	Connections *map[string]map[string][][]n8nConnectionEnd `json:"connections"`
}

type n8nNode struct {
	ID       string          `json:"id"`
	Name     string          `json:"name"`
	Type     string          `json:"type"`
	Position json.RawMessage `json:"position"`
}

type n8nConnectionEnd struct {
	Node string `json:"node"`
}

// ProjectWorkflow builds the public Graph of an n8n workflow export, field by field.
func ProjectWorkflow(raw []byte) (Graph, error) {
	if len(raw) > entity.MaxWorkflowBytes {
		return Graph{}, fmt.Errorf("ProjectWorkflow: %w: %d bytes", ErrWorkflowTooLarge, len(raw))
	}
	if !utf8.Valid(raw) {
		return Graph{}, fmt.Errorf("ProjectWorkflow: %w: not UTF-8", ErrWorkflowInvalid)
	}
	var doc n8nDoc
	if err := json.Unmarshal(raw, &doc); err != nil || doc.Nodes == nil || doc.Connections == nil {
		return Graph{}, fmt.Errorf("ProjectWorkflow: %w", ErrWorkflowInvalid)
	}
	nodes := *doc.Nodes
	if len(nodes) > maxWorkflowNodes {
		return Graph{}, fmt.Errorf("ProjectWorkflow: %w: %d nodes", ErrWorkflowTooLarge, len(nodes))
	}
	g := Graph{Nodes: make([]GraphNode, 0, len(nodes)), Edges: []GraphEdge{}}
	byName := map[string]string{}
	usedID := map[string]bool{}
	for i, n := range nodes {
		if !nodeTypeRe.MatchString(n.Type) {
			return Graph{}, fmt.Errorf("ProjectWorkflow: %w: node %d type", ErrWorkflowInvalid, i+1)
		}
		id := n.ID
		if !nodeIDRe.MatchString(id) || usedID[id] {
			id = fmt.Sprintf("n%d", i+1)
			for k := 2; usedID[id]; k++ {
				id = fmt.Sprintf("n%d-%d", i+1, k)
			}
		}
		usedID[id] = true
		if _, dup := byName[n.Name]; !dup {
			byName[n.Name] = id
		}
		x, y := position(n.Position)
		g.Nodes = append(g.Nodes, GraphNode{ID: id, Name: cleanName(n.Name), Type: n.Type, X: x, Y: y})
	}
	// Every connection end counts toward the limit, duplicates included; edges follow node order.
	conns, ends := *doc.Connections, 0
	for _, outputs := range conns {
		for _, lists := range outputs {
			for _, list := range lists {
				ends += len(list)
			}
		}
	}
	if ends > maxWorkflowEdges {
		return Graph{}, fmt.Errorf("ProjectWorkflow: %w: %d connections", ErrWorkflowTooLarge, ends)
	}
	seen := map[GraphEdge]bool{}
	for i, n := range nodes {
		if byName[n.Name] != g.Nodes[i].ID {
			continue // a later node with a duplicate name has no connections of its own
		}
		outputs := conns[n.Name]
		for _, kind := range sortedKeys(outputs) {
			for _, list := range outputs[kind] {
				for _, end := range list {
					dst, ok := byName[end.Node]
					e := GraphEdge{From: g.Nodes[i].ID, To: dst}
					if ok && !seen[e] {
						seen[e] = true
						g.Edges = append(g.Edges, e)
					}
				}
			}
		}
	}
	return g, nil
}

// WithLabels returns the graph as published: "generic" replaces every name by "Step n".
func (g Graph) WithLabels(mode string) Graph {
	out := Graph{Nodes: make([]GraphNode, len(g.Nodes)), Edges: g.Edges}
	copy(out.Nodes, g.Nodes)
	if mode != entity.LabelsGeneric {
		return out
	}
	// n8n node ids are free text a seller may have set to a step name: number them as well.
	ids := make(map[string]string, len(out.Nodes))
	for i := range out.Nodes {
		ids[out.Nodes[i].ID] = fmt.Sprintf("n%d", i+1)
		out.Nodes[i].ID = ids[out.Nodes[i].ID]
		out.Nodes[i].Name = fmt.Sprintf("Step %d", i+1)
	}
	out.Edges = make([]GraphEdge, len(g.Edges))
	for i, e := range g.Edges {
		out.Edges[i] = GraphEdge{From: ids[e.From], To: ids[e.To]}
	}
	return out
}

// position reads n8n's [x, y]; anything else (strings, overflow, NaN) is the origin.
func position(raw json.RawMessage) (float64, float64) {
	var p []float64
	if json.Unmarshal(raw, &p) != nil || len(p) != 2 {
		return 0, 0
	}
	clamp := func(v float64) float64 {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return 0
		}
		return math.Max(-maxPosition, math.Min(maxPosition, v))
	}
	return clamp(p[0]), clamp(p[1])
}

// cleanName drops control and bidi/format characters (they can reorder text on screen) and
// keeps at most 60 runes.
func cleanName(s string) string {
	var b strings.Builder
	n := 0
	for _, r := range s {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) || r == utf8.RuneError {
			continue
		}
		if n == maxNodeNameRunes {
			break
		}
		b.WriteRune(r)
		n++
	}
	return strings.TrimSpace(b.String())
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}
