package config

import (
	"fmt"
	"math/big"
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

	// Testnet wallet sandbox (ADR-054), off by default. Each key has one job:
	// sign deposit quotes, call release/refund, pay out top-ups.
	AppEnv          string
	SandboxEnabled  bool
	EscrowContract  string
	QuoteSignerKey  string
	RelayerKey      string
	FaucetKey       string
	FaucetMaxSend   *big.Int
	FaucetRecipient *big.Int
	FaucetFloor     *big.Int

	// x402 facilitator (ADR-063 §x402): agents pay testnet USDC per call; the
	// sandbox relayer pays the settle gas, so it needs the sandbox on.
	X402Enabled bool
	X402PayTo   common.Address
	X402USDC    common.Address
	X402Price   *big.Int // atomic USDC units (6 decimals)
}

func (c *Config) loadX402() error {
	c.X402Enabled = os.Getenv("X402_ENABLED") == "true"
	if !c.X402Enabled {
		return nil
	}
	if !c.SandboxEnabled {
		return fmt.Errorf("config.Load: X402_ENABLED=true needs CRYPTO_SANDBOX_ENABLED=true (the relayer pays settle gas)")
	}
	payTo, usdc := os.Getenv("X402_PAY_TO"), getEnv("X402_USDC", "0x5425890298aed601595a70AB815c96711a31Bc65")
	if !common.IsHexAddress(payTo) || !common.IsHexAddress(usdc) {
		return fmt.Errorf("config.Load: X402_PAY_TO and X402_USDC must be addresses")
	}
	c.X402PayTo, c.X402USDC = common.HexToAddress(payTo), common.HexToAddress(usdc)
	var err error
	if c.X402Price, err = weiEnv("X402_PRICE_ATOMIC", "10000"); err != nil { // 0.01 USDC
		return err
	}
	if c.X402Price.Sign() == 0 {
		return fmt.Errorf("config.Load: X402_PRICE_ATOMIC must be positive")
	}
	return nil
}

// AllowedSandboxChain reports whether the sandbox may run on a chain: testnets
// only, and a local chain only in development or test.
func (c *Config) AllowedSandboxChain(id int64) bool {
	switch id {
	case 43113, 11155111:
		return true
	case 31337:
		return c.AppEnv == "development" || c.AppEnv == "test"
	}
	return false
}

func (c *Config) loadSandbox() error {
	c.AppEnv = os.Getenv("APP_ENV")
	c.SandboxEnabled = os.Getenv("CRYPTO_SANDBOX_ENABLED") == "true"
	c.EscrowContract = os.Getenv("ESCROW_CONTRACT_ADDRESS")
	c.QuoteSignerKey = os.Getenv("QUOTE_SIGNER_PRIVATE_KEY")
	c.RelayerKey = os.Getenv("RELAYER_PRIVATE_KEY")
	c.FaucetKey = os.Getenv("FAUCET_PRIVATE_KEY")
	if !c.SandboxEnabled {
		if c.QuoteSignerKey != "" || c.RelayerKey != "" || c.FaucetKey != "" {
			return fmt.Errorf("config.Load: sandbox keys are set but CRYPTO_SANDBOX_ENABLED is not true")
		}
		return nil
	}
	if !common.IsHexAddress(c.EscrowContract) {
		return fmt.Errorf("config.Load: ESCROW_CONTRACT_ADDRESS must be set when CRYPTO_SANDBOX_ENABLED=true")
	}
	if c.QuoteSignerKey == "" || c.RelayerKey == "" {
		return fmt.Errorf("config.Load: QUOTE_SIGNER_PRIVATE_KEY and RELAYER_PRIVATE_KEY are required when CRYPTO_SANDBOX_ENABLED=true")
	}
	var err error
	if c.FaucetMaxSend, err = weiEnv("FAUCET_MAX_SEND_WEI", "100000000000000000"); err != nil { // 0.1
		return err
	}
	if c.FaucetRecipient, err = weiEnv("FAUCET_MAX_RECIPIENT_WEI", "500000000000000000"); err != nil { // 0.5
		return err
	}
	if c.FaucetFloor, err = weiEnv("FAUCET_FLOOR_WEI", "200000000000000000"); err != nil { // 0.2
		return err
	}
	return nil
}

func weiEnv(key, fallback string) (*big.Int, error) {
	v, ok := new(big.Int).SetString(getEnv(key, fallback), 10)
	if !ok || v.Sign() < 0 {
		return nil, fmt.Errorf("config.Load: %s must be a non-negative integer", key)
	}
	return v, nil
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
	if err := cfg.loadSandbox(); err != nil {
		return nil, err
	}
	if err := cfg.loadX402(); err != nil {
		return nil, err
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
