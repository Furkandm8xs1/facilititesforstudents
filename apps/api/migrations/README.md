# Database Migrations

Migrations are ordered SQL files executed by
[`../scripts/migrate.ts`](../scripts/migrate.ts). Applied filenames are recorded
in `public.schema_migration`.

## Migration history

The initial development history (formerly 15 incremental files) was consolidated
into five domain-aligned baseline migrations — one per schema:

| File                                     | Main changes                                                                                                                                                                                                                                                         |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`001_core.sql`](./001_core.sql)         | Enables `pgcrypto`; creates `core`, `wallet`, and `canteen` schemas; creates `core.user_profile` (with `auth_subject`, `email`, `student_code`, `entry_year`, `student_id`, and unique indexes) and `core.service_unit` (including `TEA_CAFE`); seeds `canteen-main` |
| [`002_wallet.sql`](./002_wallet.sql)     | Creates `wallet.account` and immutable `wallet.ledger_entry`; adds indexes; creates a wallet automatically for every profile via trigger                                                                                                                             |
| [`003_canteen.sql`](./003_canteen.sql)   | Creates `canteen.store` (`canteen-main` visible and open for ordering), `canteen.product`, `canteen.product_event`, `canteen.customer_order`, `canteen.order_item`, `canteen.order_event`, indexes, and immutability triggers                                        |
| [`004_tea_cafe.sql`](./004_tea_cafe.sql) | Creates the `tea_cafe` schema, seeds `tea-cafe-main`, creates `tea_cafe.brew` with soft-delete consistency checks (supporting both user and 10-hour system soft deletes), and installs delete/update guard triggers                                                  |
| [`005_laundry.sql`](./005_laundry.sql)   | Creates the `laundry` schema, seeds `laundry-main`, creates `laundry.tariff`, `laundry.load`, `laundry.machine_run` (fixed 2h 30m / 9000 s duration), `laundry.load_event`, occupancy indexes, and immutability/update guard triggers                                |

## Applying migrations

From the repository root:

```bash
npm run db:migrate
```

The runner:

1. Acquires a PostgreSQL advisory lock so only one migration process runs.
2. Creates `public.schema_migration` if needed.
3. Sorts `.sql` files by filename.
4. Skips filenames already recorded as applied.
5. Runs each new file in its own transaction.
6. Records the filename only after the SQL succeeds.
7. Rolls back the complete file on failure.

## Existing local databases after consolidation

The five baseline migrations use idempotent DDL (`IF NOT EXISTS`, `CREATE OR
REPLACE FUNCTION`, `DROP TRIGGER IF EXISTS`) so an already up-to-date local
database can apply `003_canteen.sql`, `004_tea_cafe.sql`, and `005_laundry.sql`
without failing on existing tables.

- **Cleanest reset (development only — wipes PostgreSQL & Zitadel data):**
  ```bash
  docker compose down -v && docker compose up -d --build
  ```
- **Keep existing local data:** If your database was already on the previous
  `015_student_code_and_id.sql`, simply running `npm run db:migrate` (or
  restarting `api`) will apply the new baseline filenames idempotently and
  install the `tea_cafe.brew` soft-delete guards. You can optionally prune old
  filenames from `public.schema_migration` afterward.

## Adding a migration

1. Never edit a migration that may already be applied outside your local
   database.
2. Create the next zero-padded filename, for example `006_feature_name.sql`.
3. Make the migration safe for current production data, not only an empty
   database.
4. Add constraints and indexes alongside the new data model.
5. Preserve financial and audit history; do not update/delete immutable ledger
   or event rows.
6. Run migration, tests, lint, and build.
7. Update this file and the affected module/database docs.
