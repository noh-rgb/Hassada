-- Participatory prices (prix participatifs): farmers declare the price they sold at today;
-- the server computes a daily estimate (median, Q1, Q3) per product and unit.
-- market_prices (admin imports) is kept as it is: nothing here changes or deletes it.

-- 1. The shared product catalogue (crops) gains a sales unit, an English name and its author,
--    so farmers can add products that are missing.
ALTER TABLE crops DROP CONSTRAINT IF EXISTS crops_category_check;
ALTER TABLE crops ADD CONSTRAINT crops_category_check
  CHECK (category IN ('vegetables','fruits','olives','grains','dairy','herbs','other'));
ALTER TABLE crops ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg','L','pcs'));
ALTER TABLE crops ADD COLUMN IF NOT EXISTS name_en text;
ALTER TABLE crops ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE crops ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- 2. One row per declaration. Original values are never edited: a moderator can only change status.
CREATE TABLE price_contributions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crop              text NOT NULL REFERENCES crops(key),
  unit              text NOT NULL CHECK (unit IN ('kg','L','pcs')),
  price             numeric(10,3) NOT NULL CHECK (price > 0 AND price < 100000),
  contribution_date date NOT NULL,             -- calendar day in Tunisia (Africa/Tunis), set by the server
  governorate       text,                       -- copied from the farmer's profile at declaration time
  market_id         uuid REFERENCES markets(id) ON DELETE SET NULL,
  is_outlier        boolean NOT NULL DEFAULT false,  -- flagged by the IQR rule, still counted
  status            text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','rejected')),
  review_reason     text,
  reviewed_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- One declaration per farmer, product and day. A declaration rejected by a moderator frees the slot
-- (the controlled correction path); the rejected row itself is kept.
CREATE UNIQUE INDEX price_contributions_one_per_day
  ON price_contributions (user_id, crop, contribution_date) WHERE status <> 'rejected';
CREATE INDEX price_contributions_by_day ON price_contributions (crop, unit, contribution_date);

-- 3. Daily statistics, one row per product, unit, day and scope ('all' = Tunisia, or a governorate key).
--    Rows of past days are never rewritten by new declarations.
CREATE TABLE daily_price_stats (
  crop           text NOT NULL REFERENCES crops(key),
  unit           text NOT NULL CHECK (unit IN ('kg','L','pcs')),
  stat_date      date NOT NULL,
  scope          text NOT NULL DEFAULT 'all',
  contributions  integer NOT NULL CHECK (contributions >= 0),
  status         text NOT NULL CHECK (status IN ('ok','insufficient')),
  median         numeric(10,3),
  q1             numeric(10,3),
  q3             numeric(10,3),
  price_min      numeric(10,3),
  price_max      numeric(10,3),
  outliers       integer NOT NULL DEFAULT 0,
  computed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (crop, unit, stat_date, scope)
);

