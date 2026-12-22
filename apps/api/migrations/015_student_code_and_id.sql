-- Add dormitory student_code (1..170, reusable once a student departs),
-- entry_year (e.g. 2026), and globally unique historical student_id (e.g. 2626).
ALTER TABLE core.user_profile
  ADD COLUMN IF NOT EXISTS student_code integer
    CHECK (student_code IS NULL OR student_code BETWEEN 1 AND 170),
  ADD COLUMN IF NOT EXISTS entry_year smallint
    CHECK (entry_year IS NULL OR entry_year BETWEEN 2000 AND 2100),
  ADD COLUMN IF NOT EXISTS student_id text
    CHECK (student_id IS NULL OR length(trim(student_id)) BETWEEN 3 AND 16);

CREATE UNIQUE INDEX IF NOT EXISTS user_profile_active_student_code_idx
  ON core.user_profile (student_code)
  WHERE status <> 'DEPARTED' AND student_code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_profile_student_id_idx
  ON core.user_profile (student_id)
  WHERE student_id IS NOT NULL;
