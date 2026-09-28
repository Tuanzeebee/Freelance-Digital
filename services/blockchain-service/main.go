package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/ethereum/go-ethereum/rpc"
	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/anchor"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/payment"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/registrar"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/wallet"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// Each pipeline needs its own config; without any the service still
	// serves /health so the compose stack stays green.
	registrarOn := cfg.ContractAddress != "" && cfg.RegistrarPrivateKey != ""
	paymentsOn := cfg.PaymentTreasury != ""
	anchorsOn := cfg.AnchorPrivateKey != ""
	registrarState, paymentsState, anchorsState := "disabled", "disabled", "disabled"
	var consumers sync.WaitGroup

	if registrarOn || paymentsOn || anchorsOn {
		// Bounded calls: without a timeout a black-holed RPC (stale keep-alive
		// socket, dead node) hangs a consumer forever instead of failing into
		// the retry/FAILED paths.
		rc, err := rpc.DialOptions(ctx, cfg.RPCURL, rpc.WithHTTPClient(&http.Client{Timeout: 15 * time.Second}))
		if err != nil {
			log.Fatalf("rpc dial %s: %v", cfg.RPCURL, err)
		}
		client := ethclient.NewClient(rc)
		chainID, err := client.ChainID(ctx)
		if err != nil {
			log.Fatalf("chain id: %v", err)
		}
		broker, err := queue.NewBroker(cfg.RabbitURL)
		if err != nil {
			log.Fatalf("rabbitmq: %v", err)
		}
		defer broker.Close()

		if registrarOn {
			w, err := wallet.New(cfg.RegistrarPrivateKey)
			if err != nil {
				log.Fatalf("wallet: %v", err)
			}
			registry, err := contract.New(client, common.HexToAddress(cfg.ContractAddress))
			if err != nil {
				log.Fatalf("contract: %v", err)
			}
			reg := registrar.New(registry, w, chainID)
			consumers.Add(1)
			go func() {
				defer consumers.Done()
				broker.ConsumeForever(ctx, reg)
			}()
			registrarState = "enabled"
			// The key only signs attestations; it never sends transactions.
			log.Printf("attestation signer %s for %s (chain %s)", w.Address(), cfg.ContractAddress, chainID)
		}
		if paymentsOn {
			v := payment.New(client, chainID, common.HexToAddress(cfg.PaymentTreasury), cfg.PaymentConfirmations)
			consumers.Add(1)
			go func() {
				defer consumers.Done()
				broker.ConsumePaymentsForever(ctx, v)
			}()
			paymentsState = "enabled"
			log.Printf("payment verifier: treasury %s, %d confirmations (chain %s)", cfg.PaymentTreasury, cfg.PaymentConfirmations, chainID)
		}
		if anchorsOn {
			a, err := anchor.New(client, cfg.AnchorPrivateKey, chainID, cfg.AnchorConfirmations)
			if err != nil {
				log.Fatalf("anchor: %v", err)
			}
			consumers.Add(1)
			go func() {
				defer consumers.Done()
				broker.ConsumeAnchorsForever(ctx, a)
			}()
			anchorsState = "enabled"
			log.Printf("evidence anchorer %s, %d confirmations (chain %s)", a.Address(), cfg.AnchorConfirmations, chainID)
		}
	}
	if !registrarOn {
		log.Println("ASSET_REGISTRY_ADDRESS / REGISTRAR_PRIVATE_KEY not set — registrar pipeline disabled")
	}
	if !paymentsOn {
		log.Println("PAYMENT_TREASURY_ADDRESS not set — wallet payment verifier disabled")
	}

	app := fiber.New(fiber.Config{
		AppName:               "blockchain-service",
		DisableStartupMessage: true,
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		// registrar=disabled: attestations are never signed (uploads wait at
		// register-params forever). payments=disabled: wallet-rail orders are
		// never confirmed. The service itself is still up.
		return c.JSON(fiber.Map{"status": "ok", "service": "blockchain-service",
			"registrar": registrarState, "payments": paymentsState, "anchors": anchorsState})
	})

	go func() {
		log.Printf("blockchain-service listening on :%s", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			log.Fatalf("listen: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	cancel()
	done := make(chan struct{})
	go func() { consumers.Wait(); close(done) }()
	select { // let in-flight verifications requeue cleanly
	case <-done:
	case <-time.After(10 * time.Second):
	}
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
