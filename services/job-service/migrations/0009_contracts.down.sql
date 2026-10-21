-- Refuse while any contract exists: its versions and signatures are the only record of what was signed.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.contracts) THEN
    RAISE EXCEPTION 'refusing to roll back 0009_contracts: contracts exist';
  END IF;
END $$;

DROP TABLE IF EXISTS job.contract_status_log;
DROP TABLE IF EXISTS job.contract_signatures;
DROP TABLE IF EXISTS job.contract_versions;
DROP TABLE IF EXISTS job.contract_parties;
DROP TABLE IF EXISTS job.contract_milestones;
DROP TABLE IF EXISTS job.contracts;
