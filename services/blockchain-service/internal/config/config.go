package config

import (
	"fmt"
	"os"
	"strconv"

	"github.com/ethereum/go-ethereum/common"
)

// Config holds runtime configuration for blockchain-service. The registrar
// private key comes from the environment in dev; production loads it from
// Vault (never from code or committed .env — security rule).
type Config struct {
	Port                string
	RabbitURL           string
	RPCURL              string
	ContractAddress     string
	RegistrarPrivateKey string

	// Wallet-rail payment verifier (ADR-004). A public address only: the
	// treasury key never reaches any service.
	PaymentTreasury      string
	PaymentConfirmations uint64

	// Evidence anchoring (ADR-004 Phase 6): a dedicated key that only pays
	// gas for 0-value self-transfers carrying Merkle roots. Env in dev, Vault
	// in production; empty disables anchoring (escrow keeps batches pending).
	AnchorPrivateKey    string
	AnchorConfirmations uint64
}

// Load reads configuration from the environment.
func Load() (*Config, error) {
	cfg := &Config{
		Port:                 getEnv("PORT", "8083"),
		RabbitURL:            getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		RPCURL:               getEnv("RPC_URL", "https://api.avax-test.network/ext/bc/C/rpc"),
		ContractAddress:      os.Getenv("ASSET_REGISTRY_ADDRESS"),
		RegistrarPrivateKey:  os.Getenv("REGISTRAR_PRIVATE_KEY"),
		PaymentTreasury:      os.Getenv("PAYMENT_TREASURY_ADDRESS"),
		PaymentConfirmations: 3,
		AnchorPrivateKey:     os.Getenv("ANCHOR_PRIVATE_KEY"),
		AnchorConfirmations:  3,
	}
	if cfg.PaymentTreasury != "" && !common.IsHexAddress(cfg.PaymentTreasury) {
		return nil, fmt.Errorf("config.Load: PAYMENT_TREASURY_ADDRESS is not an address")
	}
	if v := os.Getenv("PAYMENT_CONFIRMATIONS"); v != "" {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil || n == 0 {
			return nil, fmt.Errorf("config.Load: PAYMENT_CONFIRMATIONS must be a positive integer")
		}
		cfg.PaymentConfirmations = n
	}
	if v := os.Getenv("ANCHOR_CONFIRMATIONS"); v != "" {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil || n == 0 {
			return nil, fmt.Errorf("config.Load: ANCHOR_CONFIRMATIONS must be a positive integer")
		}
		cfg.AnchorConfirmations = n
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
