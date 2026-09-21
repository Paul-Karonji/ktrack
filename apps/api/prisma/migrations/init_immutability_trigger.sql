-- Migration: Database Immutability Trigger for VoteWatch Observations
-- Enforces cryptographic immutability by blocking updates to vote counts, candidate details,
-- timestamps, polling station, observer ID, photo URL, hash, and submission group ID.
-- Allows ONLY status updates (VALID, SUSPICIOUS, INVALID, CONFLICT).
-- Strictly blocks DELETE operations to preserve audit trail integrity.

CREATE OR REPLACE FUNCTION enforce_observation_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Block modifications to core observation and vote data
    IF NEW.votes <> OLD.votes OR
       NEW."candidateName" <> OLD."candidateName" OR
       NEW.position <> OLD.position OR
       NEW."pollingStationId" <> OLD."pollingStationId" OR
       NEW."observerId" <> OLD."observerId" OR
       NEW."photoUrl" <> OLD."photoUrl" OR
       NEW.hash <> OLD.hash OR
       NEW."createdAt" <> OLD."createdAt" OR
       NEW."submissionGroupId" <> OLD."submissionGroupId" OR
       NEW.id <> OLD.id THEN
      RAISE EXCEPTION 'Observation records are immutable. Only status flags can be updated by authorized admins.';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Observations cannot be deleted. Observations must remain in the audit record.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_observation ON "Observation";
CREATE TRIGGER trg_protect_observation
BEFORE UPDATE OR DELETE ON "Observation"
FOR EACH ROW EXECUTE FUNCTION enforce_observation_immutability();
