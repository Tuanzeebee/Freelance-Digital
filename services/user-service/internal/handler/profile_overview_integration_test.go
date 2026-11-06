package handler

import (
	"context"
	"encoding/json"
	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"net/http/httptest"
	"os"
	"testing"
	"time"
)

func TestOverviewHandler_Postgres_RealStatsAndIsolation(t *testing.T) {
	raw := os.Getenv("PROFILE_TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("PROFILE_TEST_DATABASE_URL not set: disposable migrated DB required")
		}
		t.Skip("PROFILE_TEST_DATABASE_URL not set: disposable migrated DB required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	self, other := uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{self, other} {
		if _, err = pool.Exec(ctx, `INSERT INTO accounts(id,username,email) VALUES($1,$2,$3)`, id, id.String(), id.String()+"@example.com"); err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, `INSERT INTO profiles(id,username) VALUES($1,$2)`, id, id.String()); err != nil {
			t.Fatal(err)
		}
	}
	escrow := uuid.New()
	if _, err = pool.Exec(ctx, `INSERT INTO review_eligibility(escrow_id,buyer_id,seller_id,completed_at,review_deadline,currency,amount,seller_net)VALUES($1,$2,$3,now(),now()+interval '14 days','AVAX_WEI',1000000000000000000,900000000000000000)`, escrow, other, self); err != nil {
		t.Fatal(err)
	}
	review := uuid.New()
	if _, err = pool.Exec(ctx, `INSERT INTO reviews(id,escrow_id,reviewer_id,reviewee_id,role_of_reviewer,rating,comment) VALUES($1,$2,$3,$4,'buyer',4,'verified work')`, review, escrow, other, self); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `UPDATE profiles SET timezone='Asia/Ho_Chi_Minh',location='Ha Noi' WHERE id=$1`, self); err != nil {
		t.Fatal(err)
	}
	item := uuid.New()
	if err = repository.NewPortfolioRepository(pool).Insert(ctx, &entity.PortfolioItem{ID: item, ProfileID: self, Kind: entity.PortfolioNFTOwned, NFTContract: "0xtest", TokenID: "1", Title: "Real NFT"}); err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	RegisterProfileOverview(app.Group("/api/v1"), goauth.InternalAuth("hmac"), usecase.NewOverviewUsecase(repository.NewOverviewRepository(pool)))
	get := func(id uuid.UUID) (entity.ProfileOverview, int) {
		t.Helper()
		req := httptest.NewRequest("GET", "/api/v1/profiles/me/overview", nil)
		if id != uuid.Nil {
			for k, v := range signedHeaders(id.String()) {
				req.Header.Set(k, v)
			}
		}
		res, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var body struct {
			Data entity.ProfileOverview `json:"data"`
		}
		if err = json.NewDecoder(res.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		return body.Data, res.StatusCode
	}
	got, status := get(self)
	if status != 200 || got.ReputationScore == nil || *got.ReputationScore != 80 || got.CompletedProjects != 1 || got.NFTsOwned != 1 || len(got.Earnings) != 1 || got.Earnings[0].Amount != "900000000000000000" {
		t.Fatalf("bad overview: %+v status=%d", got, status)
	}
	if len(got.Activities) < 4 {
		t.Fatal("missing persisted history")
	}
	outsider, status := get(other)
	if status != 200 || outsider.ReputationScore != nil || outsider.NFTsOwned != 0 {
		t.Fatal("another account's stats leaked")
	}
	if _, status = get(uuid.Nil); status != 401 {
		t.Fatal("unsigned overview accepted")
	}
	if _, err = pool.Exec(ctx, `UPDATE reviews SET is_hidden=true WHERE id=$1`, review); err != nil {
		t.Fatal(err)
	}
	got, _ = get(self)
	if got.ReputationScore != nil || got.ReviewCount != 0 {
		t.Fatal("hidden review still affects reputation")
	}
	if err = repository.NewPortfolioRepository(pool).DeleteNFT(ctx, self, "0xtest", "1"); err != nil {
		t.Fatal(err)
	}
	got, _ = get(self)
	if got.NFTsOwned != 0 {
		t.Fatal("removed NFT still counted")
	}
	found := false
	for _, a := range got.Activities {
		if a.Kind == "PROFILE_PORTFOLIO_REMOVED" && a.At.Before(time.Now().Add(time.Minute)) {
			found = true
		}
	}
	if !found {
		t.Fatal("NFT removal history was lost")
	}
}
