package handler

import (
	"bufio"
	"fmt"
	"os"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
)

// TestOpenAPIContract_RoutesMatchSpec asserts api/openapi.yaml and the routes
// actually registered on the Fiber app agree in BOTH directions (DoD §13:
// "openapi.yaml khớp 100% với implementation").
func TestOpenAPIContract_RoutesMatchSpec(t *testing.T) {
	spec, err := loadSpecRoutes("../../api/openapi.yaml")
	if err != nil {
		t.Fatalf("load spec: %v", err)
	}
	impl := registeredRoutes()

	for r := range spec {
		if !impl[r] {
			t.Errorf("in openapi.yaml but NOT implemented: %s", r)
		}
	}
	for r := range impl {
		if !spec[r] {
			t.Errorf("implemented but MISSING from openapi.yaml: %s", r)
		}
	}
	if t.Failed() {
		t.Logf("spec:\n%s", dump(spec))
		t.Logf("impl:\n%s", dump(impl))
	}
}

// registeredRoutes builds the app exactly like main.go (same handlers, stub
// middleware/deps — registration never invokes them) and lists its routes.
func registeredRoutes() map[string]bool {
	app := fiber.New()
	app.Get("/health", stub)
	app.Get("/.well-known/jwks.json", stub)

	api := app.Group("/api/v1")
	noRL := func(RouteLimit) fiber.Handler { return stub }
	NewAuthHandler(nil, nil, "").Register(api, stub, noRL)
	NewMeHandler(nil, nil, nil, nil, nil, nil, nil).Register(api, stub, noRL)
	NewRBACHandler(nil).Register(api, stub, stub)
	NewProfileHandler(nil, nil, nil, nil).Register(api, stub, stub, stub)
	NewKYCAdminHandler(nil).Register(api, stub, stub)
	NewKYCAdminHandler(nil).RegisterHandoff(api, noRL)
	NewSkillAdminHandler(nil).Register(api, stub, stub)
	app.Get("/media/*", stub) // mirrors main.go's Static("/media", ...) route shape

	routes := map[string]bool{}
	for _, r := range app.GetRoutes(true) {
		if r.Method == fiber.MethodHead || r.Method == fiber.MethodConnect ||
			r.Method == fiber.MethodOptions || r.Method == fiber.MethodTrace {
			continue
		}
		// Fiber params :id → OpenAPI {id}
		path := regexp.MustCompile(`:([A-Za-z0-9_]+)`).ReplaceAllString(r.Path, "{$1}")
		routes[r.Method+" "+path] = true
	}
	return routes
}

func stub(c *fiber.Ctx) error { return c.SendStatus(fiber.StatusOK) }

// loadSpecRoutes extracts "METHOD /path" pairs from our openapi.yaml. The file
// is under our control with a fixed layout (paths at 2-space indent, methods
// at 4), so a line scanner beats pulling in a YAML dependency.
func loadSpecRoutes(path string) (map[string]bool, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	pathRe := regexp.MustCompile(`^  (/[^\s:]*):\s*$`)
	methodRe := regexp.MustCompile(`^    (get|post|put|delete|patch):`)

	routes := map[string]bool{}
	inPaths := false
	current := ""
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := sc.Text()
		switch {
		case line == "paths:":
			inPaths = true
		case inPaths && len(line) > 0 && line[0] != ' ': // next top-level key
			inPaths = false
		case inPaths:
			if m := pathRe.FindStringSubmatch(line); m != nil {
				current = m[1]
			} else if m := methodRe.FindStringSubmatch(line); m != nil && current != "" {
				routes[strings.ToUpper(m[1])+" "+current] = true
			}
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	if len(routes) == 0 {
		return nil, fmt.Errorf("no routes parsed from %s", path)
	}
	return routes, nil
}

func dump(m map[string]bool) string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return strings.Join(out, "\n")
}
