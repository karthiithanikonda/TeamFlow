-- The audit trail is append-only. Application code never edits it, and this trigger
-- makes sure nothing else does either. The one allowed change is Postgres itself
-- clearing actorId when a user account is removed (ON DELETE SET NULL).
CREATE FUNCTION protect_activity_log() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."actorId" IS NULL
     AND (to_jsonb(NEW) - 'actorId') = (to_jsonb(OLD) - 'actorId') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'ActivityLog is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER activity_log_append_only
  BEFORE UPDATE OR DELETE ON "ActivityLog"
  FOR EACH ROW EXECUTE FUNCTION protect_activity_log();

-- One running sprint per project, enforced by the database even if two people press Start together.
CREATE UNIQUE INDEX "Sprint_one_active_per_project" ON "Sprint" ("projectId") WHERE "status" = 'ACTIVE';

-- Sanity checks that hold no matter which code path writes the row.
ALTER TABLE "Task" ADD CONSTRAINT "Task_hours_not_negative"
  CHECK (("estimatedHours" IS NULL OR "estimatedHours" >= 0) AND "actualHours" >= 0);
ALTER TABLE "Task" ADD CONSTRAINT "Task_dates_in_order"
  CHECK ("startDate" IS NULL OR "dueDate" IS NULL OR "startDate" <= "dueDate");
ALTER TABLE "Project" ADD CONSTRAINT "Project_dates_in_order"
  CHECK ("startDate" IS NULL OR "dueDate" IS NULL OR "startDate" <= "dueDate");
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_dates_in_order" CHECK ("startDate" <= "endDate");
