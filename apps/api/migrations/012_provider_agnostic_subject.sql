-- Widen keycloak_subject from uuid to text so non-UUID OIDC subjects
-- (such as Zitadel numeric snowflake user IDs) work seamlessly alongside
-- existing Keycloak UUID subjects.
ALTER TABLE core.user_profile
  ALTER COLUMN keycloak_subject TYPE text
  USING keycloak_subject::text;
