CREATE SCHEMA IF NOT EXISTS tea_cafe;

INSERT INTO core.service_unit (code, name, kind)
VALUES ('tea-cafe-main', 'Tea & Cafe', 'TEA_CAFE')
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    kind = EXCLUDED.kind,
    active = true;

CREATE TABLE IF NOT EXISTS tea_cafe.brew (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_unit_id uuid NOT NULL REFERENCES core.service_unit(id),
  beverage_type text NOT NULL CHECK (beverage_type IN ('TEA', 'COFFEE')),
  note text CHECK (note IS NULL OR length(trim(note)) BETWEEN 1 AND 80),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 180),
  started_at timestamptz NOT NULL DEFAULT now(),
  ready_at timestamptz NOT NULL,
  created_by_user_profile_id uuid NOT NULL REFERENCES core.user_profile(id),
  deleted_at timestamptz,
  deleted_by_user_profile_id uuid REFERENCES core.user_profile(id),
  CHECK (beverage_type <> 'TEA' OR duration_minutes = 21),
  CHECK (ready_at > started_at),
  CONSTRAINT tea_cafe_brew_delete_consistency_check
    CHECK (deleted_by_user_profile_id IS NULL OR deleted_at IS NOT NULL)
);

-- Upgrade path for databases created before system-expiry soft deletes were allowed.
DO $$
DECLARE
  legacy_constraint text;
BEGIN
  SELECT conname INTO legacy_constraint
  FROM pg_constraint
  WHERE conrelid = 'tea_cafe.brew'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%deleted_at IS NOT NULL%deleted_by_user_profile_id IS NOT NULL%';

  IF legacy_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE tea_cafe.brew DROP CONSTRAINT %I', legacy_constraint);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'tea_cafe.brew'::regclass
      AND conname = 'tea_cafe_brew_delete_consistency_check'
  ) THEN
    ALTER TABLE tea_cafe.brew
      ADD CONSTRAINT tea_cafe_brew_delete_consistency_check
      CHECK (deleted_by_user_profile_id IS NULL OR deleted_at IS NOT NULL);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS tea_cafe_brew_visible_ready_idx
  ON tea_cafe.brew (service_unit_id, ready_at, id)
  WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION tea_cafe.reject_brew_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'tea cafe brew history is immutable; use soft delete';
END;
$$;

DROP TRIGGER IF EXISTS tea_cafe_brew_immutable_delete ON tea_cafe.brew;
CREATE TRIGGER tea_cafe_brew_immutable_delete
BEFORE DELETE ON tea_cafe.brew
FOR EACH ROW EXECUTE FUNCTION tea_cafe.reject_brew_delete();

CREATE OR REPLACE FUNCTION tea_cafe.guard_brew_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.deleted_at IS NULL
    AND OLD.deleted_by_user_profile_id IS NULL
    AND NEW.deleted_at IS NOT NULL
    AND NEW.id = OLD.id
    AND NEW.service_unit_id = OLD.service_unit_id
    AND NEW.beverage_type = OLD.beverage_type
    AND NEW.note IS NOT DISTINCT FROM OLD.note
    AND NEW.duration_minutes = OLD.duration_minutes
    AND NEW.started_at = OLD.started_at
    AND NEW.ready_at = OLD.ready_at
    AND NEW.created_by_user_profile_id = OLD.created_by_user_profile_id
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'tea cafe brew history is immutable; only one-way soft delete is allowed';
END;
$$;

DROP TRIGGER IF EXISTS tea_cafe_brew_guard_update ON tea_cafe.brew;
CREATE TRIGGER tea_cafe_brew_guard_update
BEFORE UPDATE ON tea_cafe.brew
FOR EACH ROW EXECUTE FUNCTION tea_cafe.guard_brew_update();
