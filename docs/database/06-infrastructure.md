# Infrastructure — `public` Schema and Audit Trail

The `public` schema holds no business data — only migration bookkeeping.

## `public.schema_migration`

Created on demand by the migration runner
[`apps/api/scripts/migrate.ts`](../../apps/api/scripts/migrate.ts), not by a
migration file. It records which migration files have already been applied.

| Column       | Type          | Null | Default | Constraints / notes            |
| ------------ | ------------- | ---- | ------- | ------------------------------ |
| `filename`   | `text`        | no   |         | **PK**; e.g. `005_laundry.sql` |
| `applied_at` | `timestamptz` | no   | `now()` |                                |

### Relationships

None. The table has no foreign keys and nothing references it.

```mermaid
erDiagram
    SCHEMA_MIGRATION {
        text filename PK "e.g. 005_laundry.sql"
        timestamptz applied_at
    }
```

### How the runner uses it

```mermaid
flowchart TD
    A[List migrations/*.sql sorted by filename] --> B{filename in schema_migration?}
    B -- yes --> C[Skip]
    B -- no --> D[BEGIN transaction]
    D --> E[Run the SQL file]
    E --> F[INSERT filename into schema_migration]
    F --> G[COMMIT]
    E -. error .-> H[ROLLBACK and stop]
```

Because the filename is inserted in the same transaction as the SQL, a failed
migration leaves no trace and is retried on the next run.

The runner sorts `apps/api/migrations/*.sql` by filename, skips names already
present here, runs each new file in its own transaction and inserts its
filename only after the SQL succeeds.

## Audit history by domain

Audit history is kept next to each domain in immutable or guarded tables rather
than a separate central `audit` schema:

| Domain     | Audit table                                                   |
| ---------- | ------------------------------------------------------------- |
| Wallet     | `wallet.ledger_entry`                                         |
| Canteen    | `canteen.product_event`, `canteen.order_event`                |
| Tea & Cafe | `tea_cafe.brew` (one-way soft-delete guarded by triggers)     |
| Laundry    | `laundry.load_event` (plus the guarded `laundry.machine_run`) |
