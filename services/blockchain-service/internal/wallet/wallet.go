package wallet

// Manager handles secure key storage and transaction signing.
// TODO: integrate with KMS/HashiCorp Vault for production.
type Manager interface {
	Address() string
	Sign(data []byte) ([]byte, error)
}
