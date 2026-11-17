package entity

// TourIDs are the web workspace's product tours (ADR-052). They match
// apps/web/lib/tours.ts TOUR_IDS; accounts.tours_seen only ever holds these.
var TourIDs = []string{
	"main", "manage-jobs", "post-job", "post-job-scope", "post-job-budget", "post-job-pricing", "post-job-review",
	"ai-matching", "job-list", "my-proposals",
	"contracts", "messages", "wallet", "asset-marketplace", "asset-upload",
}
