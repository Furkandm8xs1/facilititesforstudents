# `core` Schema — Users and Service Units

Created by [`001_core.sql`](../../apps/api/migrations/001_core.sql); service
units for Tea & Cafe and Laundry are seeded in
[`004_tea_cafe.sql`](../../apps/api/migrations/004_tea_cafe.sql) and
[`005_laundry.sql`](../../apps/api/migrations/005_laundry.sql).

These tables are the hubs of the whole database. Almost every other table
references `core.user_profile` (who owns / who acted) or `core.service_unit`
(which service the row belongs to).

## At a glance

| Table               | Role in the system     | Rows are…                                   | Approx. volume                  |
| ------------------- | ---------------------- | ------------------------------------------- | ------------------------------- |
| `core.user_profile` | **Entity** – a person  | created on admin provisioning, never purged | one per Zitadel user            |
| `core.service_unit` | **Entity** – a service | seeded by migrations                        | a handful (canteen, laundry, …) |

**Why two hubs?** Almost every row must answer two questions: _"who did this /
who owns this?"_ → `user_profile`, and _"which service is this about?"_ →
`service_unit`. Keeping both in `core` lets every service schema stay small and
independent of the others.

## Entity–relationship diagram

Notation: `PK` primary key, `FK` foreign key, `UK` unique key. Crow's-foot
symbols: `||` exactly one, `o|` zero or one, `o{` zero or many, `|{` one or many.

```mermaid
erDiagram
    USER_PROFILE {
        uuid id PK
        text auth_subject UK "OIDC sub claim (Zitadel user ID)"
        text email UK "nullable, unique lower(email)"
        text phone_e164 UK "E.164 phone number"
        text first_name
        text last_name
        integer student_code UK "nullable, 1-170, unique while active"
        smallint entry_year "nullable, 2000-2100"
        text student_id UK "nullable, historical unique ID"
        text status "ACTIVE, SUSPENDED, DEPARTED"
        timestamptz created_at
        timestamptz updated_at
    }

    SERVICE_UNIT {
        uuid id PK
        text code UK "stable machine code"
        text name
        text kind "CANTEEN, LAUNDRY, KITCHEN, TEA_CAFE"
        boolean active
        timestamptz created_at
    }
```

### Lifecycle of a user profile

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : provisioned by admin (wallet account auto-created)
    ACTIVE --> SUSPENDED : administrative block
    SUSPENDED --> ACTIVE : unblock
    ACTIVE --> DEPARTED : leaves the organisation
    SUSPENDED --> DEPARTED : leaves the organisation
```

> [!NOTE]
> The `status` values are restricted by a `CHECK` constraint. The transitions
> above describe intended usage and are enforced by the API, not the database.

### Incoming references from other schemas

| Child column (holds the reference)                | Referenced column        | Cardinality / note | Type            |
| ------------------------------------------------- | ------------------------ | ------------------ | --------------- |
| `wallet.account.user_profile_id`                  | `core.user_profile.id`   | 1 : 1              | Foreign key     |
| `wallet.ledger_entry.actor_user_profile_id`       | `core.user_profile.id`   | N : 0..1           | Foreign key     |
| `canteen.product_event.actor_user_profile_id`     | `core.user_profile.id`   | N : 1              | Foreign key     |
| `canteen.customer_order.customer_user_profile_id` | `core.user_profile.id`   | N : 1              | Foreign key     |
| `canteen.order_event.actor_user_profile_id`       | `core.user_profile.id`   | N : 1              | Foreign key     |
| `tea_cafe.brew.created_by_user_profile_id`        | `core.user_profile.id`   | N : 1              | Foreign key     |
| `tea_cafe.brew.deleted_by_user_profile_id`        | `core.user_profile.id`   | N : 0..1           | Foreign key     |
| `laundry.tariff.updated_by_user_profile_id`       | `core.user_profile.id`   | N : 0..1           | Foreign key     |
| `laundry.load.owner_user_profile_id`              | `core.user_profile.id`   | N : 1              | Foreign key     |
| `laundry.load.created_by_user_profile_id`         | `core.user_profile.id`   | N : 1              | Foreign key     |
| `laundry.machine_run.started_by_user_profile_id`  | `core.user_profile.id`   | N : 1              | Foreign key     |
| `laundry.machine_run.removed_by_user_profile_id`  | `core.user_profile.id`   | N : 0..1           | Foreign key     |
| `laundry.load_event.actor_user_profile_id`        | `core.user_profile.id`   | N : 1              | Foreign key     |
| `canteen.store.service_unit_id`                   | `core.service_unit.id`   | 1 : 1              | Foreign key     |
| `tea_cafe.brew.service_unit_id`                   | `core.service_unit.id`   | N : 1              | Foreign key     |
| `laundry.tariff.service_unit_id`                  | `core.service_unit.id`   | 1 : 1              | Foreign key     |
| `laundry.load.service_unit_id`                    | `core.service_unit.id`   | N : 1              | Foreign key     |
| `wallet.ledger_entry.service_code`                | `core.service_unit.code` | logical, no FK     | Logical (no FK) |

---

## `core.user_profile`

Application-side profile of a person who signs in through Zitadel.

| Column         | Type          | Null | Default             | Constraints / notes                                               |
| -------------- | ------------- | ---- | ------------------- | ----------------------------------------------------------------- |
| `id`           | `uuid`        | no   | `gen_random_uuid()` | **PK**                                                            |
| `auth_subject` | `text`        | no   |                     | `UNIQUE`; OIDC `sub` claim (Zitadel user ID)                      |
| `email`        | `text`        | yes  |                     | `UNIQUE` on `lower(email)` when present                           |
| `phone_e164`   | `text`        | no   |                     | `UNIQUE`; must match `^\+[1-9][0-9]{7,14}$` (E.164)               |
| `first_name`   | `text`        | no   |                     | must not be blank                                                 |
| `last_name`    | `text`        | no   |                     | must not be blank                                                 |
| `student_code` | `integer`     | yes  |                     | 1–170; partial `UNIQUE` while `status <> 'DEPARTED'`              |
| `entry_year`   | `smallint`    | yes  |                     | 2000–2100                                                         |
| `student_id`   | `text`        | yes  |                     | 3–16 chars after trim; globally `UNIQUE` when present             |
| `status`       | `text`        | no   | `'ACTIVE'`          | `ACTIVE`, `SUSPENDED`, `DEPARTED`                                 |
| `created_at`   | `timestamptz` | no   | `now()`             |                                                                   |
| `updated_at`   | `timestamptz` | no   | `now()`             |                                                                   |

**Indexes**

| Index                                  | Columns          | Notes                                              |
| -------------------------------------- | ---------------- | -------------------------------------------------- |
| `user_profile_email_lower_idx`         | `(lower(email))` | `UNIQUE`, partial: `email IS NOT NULL`             |
| `user_profile_active_student_code_idx` | `(student_code)` | `UNIQUE`, partial: `status <> 'DEPARTED'` not null |
| `user_profile_student_id_idx`          | `(student_id)`   | `UNIQUE`, partial: `student_id IS NOT NULL`        |

**Triggers**

| Trigger                            | When                | Effect                                                                                 |
| ---------------------------------- | ------------------- | -------------------------------------------------------------------------------------- |
| `create_wallet_account_after_user` | `AFTER INSERT`, row | Calls `wallet.create_account_for_user()`, which inserts the matching `wallet.account`. |

Because of this trigger every user profile always has exactly one wallet
account.

---

## `core.service_unit`

A physical service the organisation operates (canteen, laundry, tea & cafe…).

| Column       | Type          | Null | Default             | Constraints / notes                         |
| ------------ | ------------- | ---- | ------------------- | ------------------------------------------- |
| `id`         | `uuid`        | no   | `gen_random_uuid()` | **PK**                                      |
| `code`       | `text`        | no   |                     | `UNIQUE`; stable machine-readable code      |
| `name`       | `text`        | no   |                     | Display name                                |
| `kind`       | `text`        | no   |                     | `CANTEEN`, `LAUNDRY`, `KITCHEN`, `TEA_CAFE` |
| `active`     | `boolean`     | no   | `true`              |                                             |
| `created_at` | `timestamptz` | no   | `now()`             |                                             |

**Seeded rows**

| `code`          | `name`      | `kind`     | Seeded by          |
| --------------- | ----------- | ---------- | ------------------ |
| `canteen-main`  | Ana Kantin  | `CANTEEN`  | `001_core.sql`     |
| `tea-cafe-main` | Tea & Cafe  | `TEA_CAFE` | `004_tea_cafe.sql` |
| `laundry-main`  | Çamaşırhane | `LAUNDRY`  | `005_laundry.sql`  |

The `code` values are also written into `wallet.ledger_entry.service_code`.

> [!NOTE]
> Authorization roles (`platform_admin`, `canteen_manager`, `laundry_operator`,
> …) are managed in Zitadel project grants and verified from OIDC token claims
> rather than stored in PostgreSQL.
