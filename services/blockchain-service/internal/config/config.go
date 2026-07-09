package config

import "os"

// Config holds runtime configuration for blockchain-service. The registrar
// private key comes from the environment in dev; production loads it from
// Vault (never from code or committed .env — security rule).
type Config struct {
	Port                string
	RabbitURL           string
	RPCURL              string
	ContractAddress     string
	RegistrarPrivateKey string
}

// Load reads configuration from the environment.
func Load() (*Config, error) {
	return &Config{
		Port:                getEnv("PORT", "8083"),
		RabbitURL:           getEnv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"),
		RPCURL:              getEnv("RPC_URL", "https://api.avax-test.network/ext/bc/C/rpc"),
		ContractAddress:     os.Getenv("ASSET_REGISTRY_ADDRESS"),
		RegistrarPrivateKey: os.Getenv("REGISTRAR_PRIVATE_KEY"),
	}, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
