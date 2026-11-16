package entity

import "time"

type ProfileMoney struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
}
type ProfileActivity struct {
	ID      string    `json:"id"`
	Kind    string    `json:"kind"`
	Title   string    `json:"title"`
	At      time.Time `json:"at"`
	TxHash  string    `json:"tx_hash,omitempty"`
	ChainID int64     `json:"chain_id,omitempty"`
}
type ReputationPoint struct {
	At    time.Time `json:"at"`
	Score int       `json:"score"`
}
type ProfileOverview struct {
	RatingAverage     string            `json:"rating_average"`
	ReviewCount       int               `json:"review_count"`
	CompletedProjects int               `json:"completed_projects"`
	NFTsOwned         int               `json:"nfts_owned"`
	AssetsRegistered  int               `json:"assets_registered"`
	LinkedWallets     int               `json:"linked_wallets"`
	TOTPEnabled       bool              `json:"totp_enabled"`
	ReputationScore   *int              `json:"reputation_score"`
	ReputationMethod  string            `json:"reputation_method"`
	ReputationHistory []ReputationPoint `json:"reputation_history"`
	Earnings          []ProfileMoney    `json:"earnings"`
	UnknownEarnings   int               `json:"unknown_earnings"`
	Activities        []ProfileActivity `json:"activities"`
	NextCursor        string            `json:"next_cursor,omitempty"`
}
