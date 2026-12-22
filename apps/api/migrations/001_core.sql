CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS wallet;
CREATE SCHEMA IF NOT EXISTS canteen;

CREATE TABLE IF NOT EXISTS core.user_profile (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject text NOT NULL UNIQUE,
  email text,
  phone_e164 text NOT NULL UNIQUE CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  first_name text NOT NULL CHECK (length(trim(first_name)) > 0),
  last_name text NOT NULL CHECK (length(trim(last_name)) > 0),
  student_code integer
    CHECK (student_code IS NULL OR student_code BETWEEN 1 AND 170),
  entry_year smallint
    CHECK (entry_year IS NULL OR entry_year BETWEEN 2000 AND 2100),
  student_id text
    CHECK (student_id IS NULL OR length(trim(student_id)) BETWEEN 3 AND 16),
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DEPARTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_profile_email_lower_idx
  ON core.user_profile (lower(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_profile_active_student_code_idx
  ON core.user_profile (student_code)
  WHERE status <> 'DEPARTED' AND student_code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_profile_student_id_idx
  ON core.user_profile (student_id)
  WHERE student_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS core.service_unit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  kind text NOT NULL CONSTRAINT service_unit_kind_check
    CHECK (kind IN ('CANTEEN', 'LAUNDRY', 'KITCHEN', 'TEA_CAFE')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO core.service_unit (code, name, kind)
VALUES ('canteen-main', 'Ana Kantin', 'CANTEEN')
ON CONFLICT (code) DO NOTHING;
