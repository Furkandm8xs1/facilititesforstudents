-- Store user email alongside phone_e164 on core.user_profile so Zitadel email
-- usernames and multi-field customer searches stay in sync with PostgreSQL.
ALTER TABLE core.user_profile
  ADD COLUMN IF NOT EXISTS email text;

CREATE UNIQUE INDEX IF NOT EXISTS user_profile_email_lower_idx
  ON core.user_profile (lower(email))
  WHERE email IS NOT NULL;
