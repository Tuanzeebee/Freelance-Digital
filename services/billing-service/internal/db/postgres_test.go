package db

import "testing"

func TestPoolConfig_NoPoolMaxConns_DefaultsTo10(t *testing.T) {
	cfg, err := poolConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MaxConns != 10 {
		t.Fatalf("MaxConns = %d, want 10", cfg.MaxConns)
	}
}

func TestPoolConfig_PoolMaxConnsInURL_Respected(t *testing.T) {
	cfg, err := poolConfig("postgres://u:p@localhost:5432/db?sslmode=disable&pool_max_conns=4")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MaxConns != 4 {
		t.Fatalf("MaxConns = %d, want 4", cfg.MaxConns)
	}
}

func TestPoolConfig_BadURL_ReturnsError(t *testing.T) {
	if _, err := poolConfig("postgres://u:p@localhost:notaport/db"); err == nil {
		t.Fatal("want error for an unparsable URL")
	}
}
