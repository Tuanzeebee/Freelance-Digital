package main

import (
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestLoadConfig_KeyDomainAndParentChecked(t *testing.T) {
	good := map[string]string{"PREVIEW_SITE_ENABLED": "true", "PREVIEW_SITE_KEY": strings.Repeat("ab", 32),
		"PREVIEW_SITE_DOMAIN": "Preview.Localhost", "PREVIEW_PARENT_ORIGIN": "https://provaspace.app",
		"MINIO_ACCESS_KEY": "preview-gateway", "MINIO_SECRET_KEY": "x"}
	c, err := loadConfig(env(good))
	if err != nil || !c.enabled || len(c.key) != 32 || c.domain != "preview.localhost" || c.listen != ":8096" || c.admin != ":9096" ||
		c.bucket != "asset-previews" || c.endpoint != "minio:9000" {
		t.Fatalf("%+v %v", c, err)
	}
	for name, change := range map[string][2]string{
		"short key":     {"PREVIEW_SITE_KEY", strings.Repeat("ab", 16)},
		"not hex":       {"PREVIEW_SITE_KEY", strings.Repeat("zz", 32)},
		"no domain":     {"PREVIEW_SITE_DOMAIN", ""},
		"bad domain":    {"PREVIEW_SITE_DOMAIN", "a b"},
		"parent path":   {"PREVIEW_PARENT_ORIGIN", "https://provaspace.app/x"},
		"parent star":   {"PREVIEW_PARENT_ORIGIN", "*"},
		"parent http":   {"PREVIEW_PARENT_ORIGIN", "javascript:alert(1)"},
		"no minio user": {"MINIO_ACCESS_KEY", ""},
	} {
		m := map[string]string{}
		for k, v := range good {
			m[k] = v
		}
		m[change[0]] = change[1]
		if _, err := loadConfig(env(m)); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
	// off: nothing else is needed, the gateway answers 404
	if c, err := loadConfig(env(map[string]string{})); err != nil || c.enabled {
		t.Fatalf("off: %+v %v", c, err)
	}
}
