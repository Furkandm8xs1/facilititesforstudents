# Laundry UI

- `/laundry` displays the authenticated user's active loads and history in
  read-only mode.
- `/laundry/manage` is restricted to `laundry_operator` and `laundry_manager`
  roles. Tariff price editing is shown only to `laundry_manager` and is
  re-verified inside the Server Action.
- Idempotency UUIDs for billable create, transfer, and refund actions are
  preserved for the lifetime of the form and regenerated only after a
  successful submission.
- Both customer and management screens refresh via `router.refresh()` every 20
  seconds while countdown timers tick every second. API requests use
  `cache: 'no-store'`.
- Scheduled finish times and remaining hours/minutes/seconds are shown on both
  customer and operator cards.
- Available machines are filtered by both API availability fields and active run
  records so operators are only offered idle machines.
