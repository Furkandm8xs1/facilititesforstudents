-- Rename keycloak_subject to auth_subject now that Zitadel is the sole OIDC provider.
ALTER TABLE core.user_profile
  RENAME COLUMN keycloak_subject TO auth_subject;
