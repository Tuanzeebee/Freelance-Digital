// Command loadtest_seed inserts N active, email-verified accounts
// (loadtest0@fdasmart.local … loadtestN-1@…) sharing one argon2id password,
// for scripts/k6/auth_load.js. Dev-only helper — never run against prod.
//
//	DATABASE_URL=postgres://freelance:freelance@localhost:15432/freelance?sslmode=disable \
//	  go run ./scripts/loadtest_seed -n 200
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
)

func main() {
	n := flag.Int("n", 200, "number of accounts to seed")
	password := flag.String("password", "LoadTest-Passw0rd!2026", "shared password")
	flag.Parse()

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://freelance:freelance@localhost:15432/freelance?sslmode=disable" // #nosec G101 -- local compose dev credentials, seed tool only
	}

	hash, err := appcrypto.HashPassword(*password)
	if err != nil {
		log.Fatalf("hash: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer pool.Close()

	now := time.Now().UTC()
	created := 0
	for i := 0; i < *n; i++ {
		id, err := uuid.NewV7()
		if err != nil {
			log.Fatalf("uuid: %v", err)
		}
		tag, err := pool.Exec(ctx, `
			INSERT INTO accounts (
				id, username, email, password_hash, display_name,
				is_active, status, email_verified_at, token_version,
				created_at, updated_at
			) VALUES ($1, $2, $3, $4, $5, TRUE, 'active', $6, 1, $6, $6)
			ON CONFLICT (email) DO NOTHING`,
			id, fmt.Sprintf("loadtest%d", i), fmt.Sprintf("loadtest%d@fdasmart.local", i),
			hash, fmt.Sprintf("Load Test %d", i), now,
		)
		if err != nil {
			log.Fatalf("insert %d: %v", i, err)
		}
		created += int(tag.RowsAffected())
	}
	fmt.Printf("seeded %d new accounts (of %d requested)\n", created, *n)
}
