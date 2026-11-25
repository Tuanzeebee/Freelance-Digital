package main

import (
	"context"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"sync/atomic"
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
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/relay"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/txsend"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/wallet"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/x402"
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
	sandboxOn := cfg.SandboxEnabled
	registrarState, paymentsState, anchorsState, sandboxState := "disabled", "disabled", "disabled", "disabled"
	x402State := "disabled"
	var facilitator *x402.Service
	var faucetState atomic.Value
	faucetState.Store("disabled")
	var consumers sync.WaitGroup

	if registrarOn || paymentsOn || anchorsOn || sandboxOn {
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
		if sandboxOn {
			arbiter, err := txsend.New(client, cfg.RelayerKey, chainID, cfg.PaymentConfirmations)
			if err != nil {
				log.Fatalf("relayer: %v", err)
			}
			r, err := newSandboxRelay(cfg, client, chainID, arbiter)
			if err != nil {
				log.Fatalf("sandbox: %v", err)
			}
			if cfg.X402Enabled { // same Sender: one nonce sequence for the relayer key
				facilitator = x402.New(client, arbiter, x402.Config{ChainID: chainID, USDC: cfg.X402USDC,
					PayTo: cfg.X402PayTo, Price: cfg.X402Price, Name: "USD Coin", Version: "2"})
				x402State = "enabled"
				log.Printf("x402 facilitator: %s atomic USDC %s to %s (%s)", cfg.X402Price, cfg.X402USDC, cfg.X402PayTo, facilitator.Network())
			}
			consumers.Add(1)
			go func() {
				defer consumers.Done()
				broker.ConsumeSandboxForever(ctx, r)
			}()
			go watchFaucet(ctx, r, &faucetState)
			sandboxState = "enabled"
			log.Printf("testnet wallet sandbox on (escrow %s, chain %s)", cfg.EscrowContract, chainID)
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
			"registrar": registrarState, "payments": paymentsState, "anchors": anchorsState,
			"escrow": sandboxState, "faucet": faucetState.Load(), "x402": x402State})
	})
	if facilitator != nil {
		facilitator.Mount(app)
	}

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

// newSandboxRelay builds the testnet wallet relay (ADR-054). It refuses any
// chain that is not an allowed testnet, whatever the configuration says.
func newSandboxRelay(cfg *config.Config, client *ethclient.Client, chainID *big.Int, arbiter *txsend.Sender) (*relay.Relay, error) {
	if !cfg.AllowedSandboxChain(chainID.Int64()) {
		return nil, fmt.Errorf("chain %s is not an allowed sandbox testnet", chainID)
	}
	escrow, err := contract.NewProvaEscrow(common.HexToAddress(cfg.EscrowContract))
	if err != nil {
		return nil, err
	}
	signer, err := wallet.New(cfg.QuoteSignerKey)
	if err != nil {
		return nil, fmt.Errorf("quote signer: %w", err)
	}
	var faucet *txsend.Sender
	if cfg.FaucetKey != "" {
		if faucet, err = txsend.New(client, cfg.FaucetKey, chainID, cfg.PaymentConfirmations); err != nil {
			return nil, fmt.Errorf("faucet: %w", err)
		}
	}
	return relay.New(client, escrow, chainID, signer, arbiter, faucet, relay.FaucetLimits{MaxSend: cfg.FaucetMaxSend,
		MaxRecipient: cfg.FaucetRecipient, Floor: cfg.FaucetFloor}, cfg.PaymentConfirmations), nil
}

// watchFaucet keeps /health current without an RPC call per probe.
func watchFaucet(ctx context.Context, r *relay.Relay, state *atomic.Value) {
	for {
		c, cancel := context.WithTimeout(ctx, 10*time.Second)
		s := r.FaucetState(c)
		cancel()
		if s == "low" && state.Load() != "low" {
			log.Println("WARNING: testnet faucet is low, top-ups will start failing")
		}
		state.Store(s)
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Minute):
		}
	}
}
