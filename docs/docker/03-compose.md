# Docker Compose Explained

Docker Compose describes the complete four-service system in one YAML file. It
defines which images to build or download, runtime environment variables,
published ports, storage, startup dependencies, health checks, restart
policies, and network aliases.

The canonical file is [`compose.yaml`](../../compose.yaml).

## Complete compose.yaml

```yaml
name: hizmet

services:
  postgres:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-hizmet}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-hizmet_dev_password}
      POSTGRES_DB: ${POSTGRES_DB:-hizmet}
    ports:
      - '127.0.0.1:${POSTGRES_PORT:-55432}:5432'
    volumes:
      - postgres_data:/var/lib/postgresql
      - ./infra/postgres/init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test:
        [
          'CMD-SHELL',
          'pg_isready -U ${POSTGRES_USER:-hizmet} -d ${POSTGRES_DB:-hizmet}',
        ]
      interval: 5s
      timeout: 5s
      retries: 10
    restart: unless-stopped

  zitadel:
    image: ghcr.io/zitadel/zitadel:latest
    user: '0'
    command: start-from-init --masterkeyFromEnv --tlsMode disabled
    environment:
      ZITADEL_MASTERKEY: ${ZITADEL_MASTERKEY:?ZITADEL_MASTERKEY must be 32 chars in .env}
      ZITADEL_EXTERNALDOMAIN: ${ZITADEL_EXTERNAL_DOMAIN:-zitadel.localhost}
      ZITADEL_EXTERNALPORT: ${ZITADEL_EXTERNAL_PORT:-8080}
      ZITADEL_EXTERNALSECURE: ${ZITADEL_EXTERNAL_SECURE:-false}
      ZITADEL_DATABASE_POSTGRES_HOST: postgres
      ZITADEL_DATABASE_POSTGRES_PORT: '5432'
      ZITADEL_DATABASE_POSTGRES_DATABASE: zitadel
      ZITADEL_DATABASE_POSTGRES_ADMIN_USERNAME: ${POSTGRES_USER:-hizmet}
      ZITADEL_DATABASE_POSTGRES_ADMIN_PASSWORD: ${POSTGRES_PASSWORD:-hizmet_dev_password}
      ZITADEL_DATABASE_POSTGRES_ADMIN_SSL_MODE: disable
      ZITADEL_DATABASE_POSTGRES_USER_USERNAME: ${POSTGRES_USER:-hizmet}
      ZITADEL_DATABASE_POSTGRES_USER_PASSWORD: ${POSTGRES_PASSWORD:-hizmet_dev_password}
      ZITADEL_DATABASE_POSTGRES_USER_SSL_MODE: disable
      ZITADEL_FIRSTINSTANCE_ORG_NAME: Hizmet
      ZITADEL_DEFAULTINSTANCE_FEATURES_LOGINV2_REQUIRED: 'false'
      ZITADEL_FIRSTINSTANCE_ORG_HUMAN_USERNAME: ${ZITADEL_ADMIN_USERNAME:-admin@hizmet.localhost}
      ZITADEL_FIRSTINSTANCE_ORG_HUMAN_PASSWORD: ${ZITADEL_ADMIN_PASSWORD:-Password1!}
      ZITADEL_FIRSTINSTANCE_ORG_HUMAN_PASSWORDCHANGEREQUIRED: 'false'
      ZITADEL_FIRSTINSTANCE_PATPATH: /machinekey/admin.pat
      ZITADEL_FIRSTINSTANCE_ORG_MACHINE_MACHINE_USERNAME: portal-admin-service
      ZITADEL_FIRSTINSTANCE_ORG_MACHINE_MACHINE_NAME: Portal Admin Service
      ZITADEL_FIRSTINSTANCE_ORG_MACHINE_PAT_EXPIRATIONDATE: '2030-01-01T00:00:00Z'
      ZITADEL_INSTRUMENTATION_METRIC_EXPORTER_TYPE: prometheus
    ports:
      - '0.0.0.0:8080:8080'
    volumes:
      - zitadel_bootstrap:/machinekey
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      default:
        aliases:
          - zitadel.localhost
    restart: unless-stopped

  api:
    build:
      context: .
      dockerfile: Dockerfile.api
    environment:
      API_PORT: '3001'
      CORS_ORIGIN: ${PUBLIC_WEB_URL:?PUBLIC_WEB_URL must be set in .env}
      DATABASE_URL: postgresql://${POSTGRES_USER:-hizmet}:${POSTGRES_PASSWORD:-hizmet_dev_password}@postgres:5432/${POSTGRES_DB:-hizmet}
      ZITADEL_ISSUER: ${PUBLIC_ZITADEL_URL:-http://zitadel.localhost:8080}
      ZITADEL_PROJECT_ID: ${ZITADEL_PROJECT_ID:?ZITADEL_PROJECT_ID must be set in .env}
      ZITADEL_AUDIENCE: ${ZITADEL_AUDIENCE:-${ZITADEL_PROJECT_ID}}
      ZITADEL_ADMIN_TOKEN: ${ZITADEL_ADMIN_TOKEN:?ZITADEL_ADMIN_TOKEN must be set in .env}
    ports:
      - '127.0.0.1:3001:3001'
    depends_on:
      postgres:
        condition: service_healthy
      zitadel:
        condition: service_started
    healthcheck:
      test:
        [
          'CMD',
          'node',
          '-e',
          "fetch('http://127.0.0.1:3001/api/v1/health').then((response) => { if (!response.ok) process.exit(1) }).catch(() => process.exit(1))",
        ]
      interval: 5s
      timeout: 5s
      retries: 12
      start_period: 10s
    restart: unless-stopped

  web:
    build:
      context: .
      dockerfile: Dockerfile.web
    environment:
      AUTH_SECRET: ${AUTH_SECRET:?AUTH_SECRET must be set in .env}
      AUTH_TRUST_HOST: 'true'
      AUTH_URL: ${PUBLIC_WEB_URL:?PUBLIC_WEB_URL must be set in .env}
      AUTH_ZITADEL_ID: ${AUTH_ZITADEL_ID:?AUTH_ZITADEL_ID must be set in .env}
      AUTH_ZITADEL_SECRET: ${AUTH_ZITADEL_SECRET:-}
      AUTH_ZITADEL_ISSUER: ${PUBLIC_ZITADEL_URL:-http://zitadel.localhost:8080}
      AUTH_ZITADEL_PROJECT_ID: ${ZITADEL_PROJECT_ID:?ZITADEL_PROJECT_ID must be set in .env}
      API_BASE_URL: http://api:3001/api/v1
      HOSTNAME: 0.0.0.0
      PORT: '3000'
    ports:
      - '0.0.0.0:3000:3000'
    depends_on:
      api:
        condition: service_healthy
      zitadel:
        condition: service_started
    healthcheck:
      test:
        [
          'CMD',
          'node',
          '-e',
          "fetch('http://127.0.0.1:3000/login').then((response) => { if (!response.ok) process.exit(1) }).catch(() => process.exit(1))",
        ]
      interval: 5s
      timeout: 5s
      retries: 12
      start_period: 10s
    restart: unless-stopped

volumes:
  postgres_data:
  zitadel_bootstrap:
```

## Project name

```yaml
name: hizmet
```

The explicit project name makes generated resource names predictable:

- containers are named like `hizmet-api-1`;
- the default network is `hizmet_default`;
- the named volume is `hizmet_postgres_data`;
- locally built images are named `hizmet-api` and `hizmet-web`.

Without an explicit name, Compose normally derives the project name from the
directory or a command-line option.

## Services

`services` is a map of logical service names. A service describes how to run
one or more equivalent containers. This local stack runs one container for each
service.

The service name also becomes a DNS hostname on the Compose network. For
example, the API can connect to `postgres:5432` because the database service is
named `postgres`.

## PostgreSQL service

### Image

```yaml
image: postgres:18-alpine
```

Compose pulls the official PostgreSQL 18 Alpine image when it is not already
available locally. Pinning `18-alpine` avoids silently moving to a different
major PostgreSQL version.

### Initialization environment

```yaml
environment:
  POSTGRES_USER: ${POSTGRES_USER:-hizmet}
  POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-hizmet_dev_password}
  POSTGRES_DB: ${POSTGRES_DB:-hizmet}
```

The official image uses these variables when initializing an empty data
directory:

- `POSTGRES_USER` creates the initial database role;
- `POSTGRES_PASSWORD` sets its password;
- `POSTGRES_DB` creates the default application database.

Changing these values after a volume has already been initialized does not
rename existing roles or databases. Environment variables configure the
initialization process; the persisted cluster remains authoritative afterward.

### Port publication

```yaml
ports:
  - '127.0.0.1:${POSTGRES_PORT:-55432}:5432'
```

PostgreSQL listens on `5432` inside the container. The host publishes it on
`127.0.0.1:55432` by default. Binding to `127.0.0.1` prevents other machines
on the local network from connecting directly.

Zitadel and the API do not use host port `55432`. They connect through the
private network on `postgres:5432`.

### Persistent and initialization mounts

```yaml
volumes:
  - postgres_data:/var/lib/postgresql
  - ./infra/postgres/init:/docker-entrypoint-initdb.d:ro
```

The first line is a named volume. It owns the PostgreSQL data files and survives
container replacement.

The second line is a read-only bind mount. The official image executes
initialization files from this directory only when the database cluster is
empty. The project uses it to create the separate `zitadel` database.

### PostgreSQL health check

```yaml
healthcheck:
  test:
    [
      'CMD-SHELL',
      'pg_isready -U ${POSTGRES_USER:-hizmet} -d ${POSTGRES_DB:-hizmet}',
    ]
  interval: 5s
  timeout: 5s
  retries: 10
```

`pg_isready` checks whether PostgreSQL accepts connections. Docker executes
the probe every five seconds, waits up to five seconds per probe, and marks the
container unhealthy after ten consecutive failures.

`CMD-SHELL` runs the probe through the container shell, allowing variable
substitution in the command.

## Zitadel service

### Image and command

```yaml
image: ghcr.io/zitadel/zitadel:latest
command: start-from-init --masterkeyFromEnv --tlsMode disabled
```

`start-from-init` initializes the database and first instance on a fresh
PostgreSQL volume, then starts the HTTP/gRPC server on port `8080`. `--tlsMode
disabled` is intended for local development; a public deployment should terminate
TLS at a reverse proxy and set `ZITADEL_EXTERNAL_SECURE=true`.

### Database configuration

```yaml
environment:
  ZITADEL_DATABASE_POSTGRES_HOST: postgres
  ZITADEL_DATABASE_POSTGRES_PORT: '5432'
  ZITADEL_DATABASE_POSTGRES_DATABASE: zitadel
  ZITADEL_DATABASE_POSTGRES_ADMIN_USERNAME: ${POSTGRES_USER:-hizmet}
  ZITADEL_DATABASE_POSTGRES_ADMIN_PASSWORD: ${POSTGRES_PASSWORD:-hizmet_dev_password}
```

Zitadel stores its state in the `zitadel` database inside the PostgreSQL
service. Replacing the Zitadel container does not delete users, projects, or
role grants as long as `hizmet_postgres_data` remains.

### Bootstrap administrator and machine key

`ZITADEL_FIRSTINSTANCE_*` variables create the initial organization (`Hizmet`),
human administrator, and the `portal-admin-service` machine user whose Personal
Access Token is written to `/machinekey/admin.pat` inside the
`zitadel_bootstrap` named volume.

### Startup dependency

```yaml
depends_on:
  postgres:
    condition: service_healthy
```

Compose starts Zitadel only after the PostgreSQL health check succeeds.

### Network alias

```yaml
networks:
  default:
    aliases:
      - zitadel.localhost
```

The alias makes `zitadel.localhost` resolve to the Zitadel container from other
containers. On the host, `zitadel.localhost` resolves to loopback and uses
published port `8080`. This shared hostname gives browser and server-side
OpenID Connect clients the exact same issuer URL.

### Prometheus metrics

```yaml
ZITADEL_INSTRUMENTATION_METRIC_EXPORTER_TYPE: prometheus
```

Enables Zitadel's `/debug/metrics` endpoint so the optional monitoring stack
can scrape Zitadel metrics over the private Docker network.

## API service

### Local image build

```yaml
build:
  context: .
  dockerfile: Dockerfile.api
```

Compose builds from the repository root using `Dockerfile.api`. The root is
needed for the npm workspace lockfile and manifests.

### Runtime environment

```yaml
API_PORT: '3001'
CORS_ORIGIN: ${PUBLIC_WEB_URL:?PUBLIC_WEB_URL must be set in .env}
DATABASE_URL: postgresql://...@postgres:5432/hizmet
ZITADEL_ISSUER: ${PUBLIC_ZITADEL_URL:-http://zitadel.localhost:8080}
```

- `API_PORT` selects the internal NestJS port;
- `CORS_ORIGIN` permits browser requests from the configured portal origin;
- `DATABASE_URL` connects to PostgreSQL over the private network;
- `ZITADEL_ISSUER` is both the expected token issuer and the JWKS base URL.

The remaining Zitadel variables (`ZITADEL_PROJECT_ID`, `ZITADEL_AUDIENCE`,
`ZITADEL_ADMIN_TOKEN`) configure JWT audience verification and the machine
account used for user and role administration.

### API port

```yaml
ports:
  - '127.0.0.1:3001:3001'
```

Publishing the API locally makes its public health endpoint and debugging
requests available from the host. The web container uses `api:3001` instead
of this host mapping.

### API startup dependencies

```yaml
depends_on:
  postgres:
    condition: service_healthy
  zitadel:
    condition: service_started
```

The database must be healthy before the API entrypoint runs migrations.
Zitadel must at least be started. The API initializes its Zitadel JWKS client
lazily, so it can start before the identity server completes every startup task.

### API health check

```yaml
healthcheck:
  test:
    [
      'CMD',
      'node',
      '-e',
      "fetch('http://127.0.0.1:3001/api/v1/health').then((response) => { if (!response.ok) process.exit(1) }).catch(() => process.exit(1))",
    ]
  interval: 5s
  timeout: 5s
  retries: 12
  start_period: 10s
```

`CMD` is the exec-form health check. It launches Node directly without a
shell. Node.js 24 includes `fetch`, so the runtime image does not need curl.

The probe exits successfully only for an HTTP success response. `start_period`
allows ten seconds for migrations and NestJS startup before failures count
toward the retry limit.

## Web service

### Local image build

```yaml
build:
  context: .
  dockerfile: Dockerfile.web
```

Compose uses the Next.js standalone multi-stage build described in the
Dockerfile chapter.

### Auth.js configuration

```yaml
AUTH_SECRET: ${AUTH_SECRET:?AUTH_SECRET must be set in .env}
AUTH_TRUST_HOST: 'true'
AUTH_URL: ${PUBLIC_WEB_URL:?PUBLIC_WEB_URL must be set in .env}
AUTH_ZITADEL_ID: ${AUTH_ZITADEL_ID:?AUTH_ZITADEL_ID must be set in .env}
AUTH_ZITADEL_SECRET: ${AUTH_ZITADEL_SECRET:-}
AUTH_ZITADEL_ISSUER: ${PUBLIC_ZITADEL_URL:-http://zitadel.localhost:8080}
AUTH_ZITADEL_PROJECT_ID: ${ZITADEL_PROJECT_ID:?ZITADEL_PROJECT_ID must be set in .env}
```

- `AUTH_SECRET` encrypts and signs Auth.js session material and is mandatory;
- `AUTH_TRUST_HOST` allows the configured host header in this deployment;
- `AUTH_URL` establishes the canonical public callback origin;
- `AUTH_ZITADEL_ID` and `AUTH_ZITADEL_SECRET` identify the Zitadel OIDC web app;
- `AUTH_ZITADEL_ISSUER` must match the issuer used in Zitadel tokens and discovery.

### Server-to-server API URL

```yaml
API_BASE_URL: http://api:3001/api/v1
```

Next.js server components and server actions call NestJS across the Compose
network. A browser cannot resolve the hostname `api`, but it does not need to:
these API calls are executed by the Next.js server.

### Listening address and port

```yaml
HOSTNAME: 0.0.0.0
PORT: '3000'
```

`0.0.0.0` tells Next.js to accept connections on the container interface.
Listening only on `127.0.0.1` inside the container would make the service
unreachable through Docker networking.

```yaml
ports:
  - '127.0.0.1:3000:3000'
```

The portal is published only on the host's loopback interface.

### Web dependency and health check

The web service waits until the API health check passes. Its own health check
requests `/login`, a public page that verifies the Next.js server is able to
serve the application without requiring a user session.

## Default network

No top-level custom `networks` declaration is required. Compose creates
`hizmet_default` automatically and connects all four services.

The internal request paths are:

| Caller  | Target     | Address used inside Docker          |
| ------- | ---------- | ----------------------------------- |
| Web     | API        | `http://api:3001/api/v1`            |
| API     | PostgreSQL | `postgresql://postgres:5432/hizmet` |
| API     | Zitadel    | `http://zitadel.localhost:8080`     |
| Zitadel | PostgreSQL | `postgres:5432` (`zitadel` DB)      |

PostgreSQL is not reachable from the web container through an application
configuration path. Business data access is owned by the API.

## Named volume lifecycle

The top-level declaration:

```yaml
volumes:
  postgres_data:
```

tells Compose to create and manage a named volume. With project name `hizmet`,
the actual Docker object is `hizmet_postgres_data`.

Lifecycle examples:

| Command                        | Containers | Network | Named volume |
| ------------------------------ | ---------- | ------- | ------------ |
| `docker compose stop`          | Kept       | Kept    | Kept         |
| `docker compose restart`       | Kept       | Kept    | Kept         |
| `docker compose down`          | Removed    | Removed | Kept         |
| `docker compose down -v`       | Removed    | Removed | **Removed**  |
| `docker compose up -d --build` | Reconciled | Created | Reused       |

Removing an application image does not remove the database volume. Removing the
volume does remove the PostgreSQL cluster data.

## Startup graph

```text
postgres --healthy--> zitadel --started--+
    |                                    |
    +--healthy--> api --healthy----------+--> web
```

`depends_on` controls startup and Compose reconciliation. It does not mean a
service will permanently stop if a dependency later becomes unavailable. Each
application must still handle transient connection failures, and operators must
monitor runtime health.

## Validate the rendered configuration

Compose expands `.env` substitutions before creating containers. Validate the
file without starting anything:

```bash
docker compose config --quiet
```

To inspect the rendered configuration:

```bash
docker compose config
```

The second command prints resolved environment values and may expose secrets in
terminal history or logs. Use it carefully.
