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

// chainAdapter implements registrar.Chain over the bound contract + wallet.
type chainAdapter struct {
	registry *contract.Registry
	wallet   *wallet.Wallet
}

func (c *chainAdapter) Register(ctx context.Context, p contract.RegisterParams) (string, uint64, [32]byte, error) {
	opts, err := c.wallet.TransactOpts()
	if err != nil {
		return "", 0, [32]byte{}, err
	}
	receipt, assetID, err := c.registry.Register(ctx, opts, p)
	if err != nil {
		if receipt != nil {
			return receipt.TxHash.Hex(), receipt.BlockNumber.Uint64(), assetID, err
		}
		return "", 0, assetID, err
	}
	return receipt.TxHash.Hex(), receipt.BlockNumber.Uint64(), assetID, nil
}

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// The registrar pipeline needs chain + broker config; without it the
	// service still serves /health so the compose stack stays green.
	if cfg.ContractAddress != "" && cfg.RegistrarPrivateKey != "" {
		client, err := ethclient.DialContext(ctx, cfg.RPCURL)
		if err != nil {
			log.Fatalf("rpc dial %s: %v", cfg.RPCURL, err)
		}
		chainID, err := client.ChainID(ctx)
		if err != nil {
			log.Fatalf("chain id: %v", err)
		}
		w, err := wallet.New(cfg.RegistrarPrivateKey, chainID)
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

		reg := registrar.New(&chainAdapter{registry: registry, wallet: w}, w.Address())
		go func() {
			if err := broker.ConsumeDetections(ctx, reg); err != nil {
				log.Fatalf("consumer: %v", err)
			}
		}()
		log.Printf("registrar %s watching %s (chain %s)", w.Address(), cfg.ContractAddress, chainID)
	} else {
		log.Println("ASSET_REGISTRY_ADDRESS / REGISTRAR_PRIVATE_KEY not set — registrar pipeline disabled")
	}

	app := fiber.New(fiber.Config{
		AppName:               "blockchain-service",
		DisableStartupMessage: true,
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "blockchain-service"})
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
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
