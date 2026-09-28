package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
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

	// The registrar pipeline needs chain + broker config; without it the
	// service still serves /health so the compose stack stays green.
	done := make(chan struct{})
	registrarState := "disabled"
	if cfg.ContractAddress != "" && cfg.RegistrarPrivateKey != "" {
		client, err := ethclient.DialContext(ctx, cfg.RPCURL)
		if err != nil {
			log.Fatalf("rpc dial %s: %v", cfg.RPCURL, err)
		}
		chainID, err := client.ChainID(ctx)
		if err != nil {
			log.Fatalf("chain id: %v", err)
		}
		w, err := wallet.New(cfg.RegistrarPrivateKey)
		if err != nil {
			log.Fatalf("wallet: %v", err)
		}
		registry, err := contract.New(client, common.HexToAddress(cfg.ContractAddress))
		if err != nil {
			log.Fatalf("contract: %v", err)
		}
		broker, err := queue.NewBroker(cfg.RabbitURL)
		if err != nil {
			log.Fatalf("rabbitmq: %v", err)
		}
		defer broker.Close()

		reg := registrar.New(registry, w, chainID)
		go func() {
			defer close(done)
			broker.ConsumeForever(ctx, reg)
		}()
		registrarState = "enabled"
		// The key only signs attestations; it never sends transactions.
		log.Printf("attestation signer %s for %s (chain %s)", w.Address(), cfg.ContractAddress, chainID)
	} else {
		close(done)
		log.Println("ASSET_REGISTRY_ADDRESS / REGISTRAR_PRIVATE_KEY not set — registrar pipeline disabled")
	}

	app := fiber.New(fiber.Config{
		AppName:               "blockchain-service",
		DisableStartupMessage: true,
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		// registrar=disabled means attestations are never signed (uploads wait at
		// register-params forever) even though the service itself is up.
		return c.JSON(fiber.Map{"status": "ok", "service": "blockchain-service", "registrar": registrarState})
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
	select { // let in-flight verifications requeue cleanly
	case <-done:
	case <-time.After(10 * time.Second):
	}
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
