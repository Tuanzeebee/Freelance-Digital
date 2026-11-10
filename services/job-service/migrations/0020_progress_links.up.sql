-- Progress update links (docs/planning/delivery-milestone 04 §3.7; O6): up to 3 https links per update,
-- never fetched. An update without links keeps '[]', and the hash chain payload leaves the key out then,
-- so every older update still rebuilds to the hash it was chained with.
ALTER TABLE job.contract_progress_updates
  ADD COLUMN links JSONB NOT NULL DEFAULT '[]'
  CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 3);
