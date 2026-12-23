CREATE TABLE IF NOT EXISTS canteen.store (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_unit_id uuid NOT NULL UNIQUE REFERENCES core.service_unit(id),
  customer_visible boolean NOT NULL DEFAULT false,
  ordering_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO canteen.store (service_unit_id, customer_visible, ordering_enabled)
SELECT id, code = 'canteen-main', code = 'canteen-main'
FROM core.service_unit
WHERE kind = 'CANTEEN'
ON CONFLICT (service_unit_id) DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS canteen_single_customer_visible_idx
  ON canteen.store (customer_visible)
  WHERE customer_visible;

CREATE TABLE IF NOT EXISTS canteen.product (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canteen_id uuid NOT NULL REFERENCES canteen.store(id),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  name_key text NOT NULL CHECK (length(trim(name_key)) BETWEEN 1 AND 120),
  price_minor bigint NOT NULL CHECK (
    price_minor > 0 AND price_minor % 100 = 0
  ),
  stock_on_hand bigint NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0),
  stock_reserved bigint NOT NULL DEFAULT 0 CHECK (
    stock_reserved >= 0 AND stock_reserved <= stock_on_hand
  ),
  listed boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (canteen_id, name_key)
);

CREATE INDEX IF NOT EXISTS canteen_product_customer_catalog_idx
  ON canteen.product (canteen_id, name)
  WHERE archived_at IS NULL AND listed;

CREATE TABLE IF NOT EXISTS canteen.product_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES canteen.product(id),
  event_type text NOT NULL CHECK (
    event_type IN (
      'CREATED',
      'UPDATED',
      'STOCK_SET',
      'LISTED',
      'UNLISTED',
      'ARCHIVED',
      'REACTIVATED'
    )
  ),
  actor_user_profile_id uuid NOT NULL REFERENCES core.user_profile(id),
  before_state jsonb,
  after_state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS canteen_product_event_product_created_idx
  ON canteen.product_event (product_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION canteen.reject_product_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'canteen product events are immutable';
END;
$$;

DROP TRIGGER IF EXISTS product_event_immutable ON canteen.product_event;
CREATE TRIGGER product_event_immutable
BEFORE UPDATE OR DELETE ON canteen.product_event
FOR EACH ROW EXECUTE FUNCTION canteen.reject_product_event_mutation();

CREATE TABLE IF NOT EXISTS canteen.customer_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canteen_id uuid NOT NULL REFERENCES canteen.store(id),
  customer_user_profile_id uuid NOT NULL REFERENCES core.user_profile(id),
  status text NOT NULL DEFAULT 'PLACED' CONSTRAINT customer_order_status_check
    CHECK (
      status IN (
        'PLACED',
        'PREPARING',
        'READY',
        'DELIVERED',
        'CANCELLED',
        'CANCELLED_BY_CANTEEN'
      )
    ),
  total_minor bigint NOT NULL CHECK (total_minor > 0),
  idempotency_key text NOT NULL UNIQUE
    CHECK (length(idempotency_key) BETWEEN 8 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS canteen.order_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES canteen.customer_order(id),
  product_id uuid NOT NULL REFERENCES canteen.product(id),
  product_name text NOT NULL CHECK (length(trim(product_name)) BETWEEN 1 AND 120),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor > 0),
  quantity bigint NOT NULL CHECK (quantity > 0),
  line_total_minor bigint NOT NULL CHECK (
    line_total_minor > 0
    AND line_total_minor = unit_price_minor * quantity
  ),
  UNIQUE (order_id, product_id)
);

CREATE TABLE IF NOT EXISTS canteen.order_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES canteen.customer_order(id),
  from_status text,
  to_status text NOT NULL,
  actor_user_profile_id uuid NOT NULL REFERENCES core.user_profile(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS customer_order_customer_created_idx
  ON canteen.customer_order (customer_user_profile_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS customer_order_canteen_status_created_idx
  ON canteen.customer_order (canteen_id, status, created_at, id);

CREATE INDEX IF NOT EXISTS order_item_order_idx
  ON canteen.order_item (order_id);

CREATE OR REPLACE FUNCTION canteen.reject_order_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'canteen order history entries are immutable';
END;
$$;

DROP TRIGGER IF EXISTS order_item_immutable ON canteen.order_item;
CREATE TRIGGER order_item_immutable
BEFORE UPDATE OR DELETE ON canteen.order_item
FOR EACH ROW EXECUTE FUNCTION canteen.reject_order_history_mutation();

DROP TRIGGER IF EXISTS order_event_immutable ON canteen.order_event;
CREATE TRIGGER order_event_immutable
BEFORE UPDATE OR DELETE ON canteen.order_event
FOR EACH ROW EXECUTE FUNCTION canteen.reject_order_history_mutation();
