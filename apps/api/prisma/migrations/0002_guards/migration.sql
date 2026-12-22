-- At most one open conflict per station and contest.
CREATE UNIQUE INDEX "Conflict_one_open" ON "Conflict" ("pollingStationId", "contestId") WHERE "resolvedAt" IS NULL;

CREATE FUNCTION vw_reject_change() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% on "%" is not allowed: records are immutable', TG_OP, TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

-- Submissions: only the status and review columns may change.
CREATE FUNCTION vw_protect_submission() RETURNS TRIGGER AS $$
BEGIN
  IF (NEW."id", NEW."clientKey", NEW."observerId", NEW."pollingStationId", NEW."contestId",
      NEW."photoId", NEW."correctsId", NEW."createdAt", NEW."hash")
     IS DISTINCT FROM
     (OLD."id", OLD."clientKey", OLD."observerId", OLD."pollingStationId", OLD."contestId",
      OLD."photoId", OLD."correctsId", OLD."createdAt", OLD."hash") THEN
    RAISE EXCEPTION 'Submission records are immutable: only status and review fields may change';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER vw_submission_update BEFORE UPDATE ON "Submission" FOR EACH ROW EXECUTE FUNCTION vw_protect_submission();
CREATE TRIGGER vw_submission_delete BEFORE DELETE ON "Submission" FOR EACH ROW EXECUTE FUNCTION vw_reject_change();
CREATE TRIGGER vw_entry_change BEFORE UPDATE OR DELETE ON "VoteEntry" FOR EACH ROW EXECUTE FUNCTION vw_reject_change();
CREATE TRIGGER vw_photo_change BEFORE UPDATE OR DELETE ON "Photo" FOR EACH ROW EXECUTE FUNCTION vw_reject_change();
CREATE TRIGGER vw_audit_change BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION vw_reject_change();

CREATE TRIGGER vw_submission_truncate BEFORE TRUNCATE ON "Submission" FOR EACH STATEMENT EXECUTE FUNCTION vw_reject_change();
CREATE TRIGGER vw_entry_truncate BEFORE TRUNCATE ON "VoteEntry" FOR EACH STATEMENT EXECUTE FUNCTION vw_reject_change();
CREATE TRIGGER vw_photo_truncate BEFORE TRUNCATE ON "Photo" FOR EACH STATEMENT EXECUTE FUNCTION vw_reject_change();
CREATE TRIGGER vw_audit_truncate BEFORE TRUNCATE ON "AuditLog" FOR EACH STATEMENT EXECUTE FUNCTION vw_reject_change();

-- Second layer against Supabase's public API: row level security with no
-- policies denies every role except the table owner (the API's role).
DO $$
DECLARE t record; r text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON public.%I FROM %I', t.tablename, r);
      END IF;
    END LOOP;
  END LOOP;
END;
$$;
