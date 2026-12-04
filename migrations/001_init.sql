-- HASSADA backend: schema
-- Weights are in kilograms (3 decimals), money in Tunisian dinars (3 decimals = millimes).
-- Quality grades follow the app: excellent (ممتازة), good (جيدة), medium (متوسطة).

CREATE TABLE crops (
  key          text PRIMARY KEY,               -- tomato, potato, pepper, ...
  name_ar      text NOT NULL,
  name_fr      text,
  category     text NOT NULL CHECK (category IN ('vegetables','fruits','olives','grains')),
  image_url    text
);

CREATE TABLE markets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar      text NOT NULL UNIQUE,
  short_name_ar text NOT NULL,                 -- "بئر القصعة", used in price lists
  governorate  text NOT NULL,
  city_ar      text,
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  opens_at     text,                           -- '04:00'
  closes_at    text,                           -- '12:00'
  hours_confirmed boolean NOT NULL DEFAULT false,
  categories   text[] NOT NULL DEFAULT '{vegetables,fruits}',
  -- No phone numbers are published; contact goes through the market's administration page if one exists.
  contact_url  text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone          text NOT NULL UNIQUE,
  name           text NOT NULL,
  password_hash  text NOT NULL,
  role           text NOT NULL DEFAULT 'worker' CHECK (role IN ('worker','buyer','admin')),
  governorate    text,
  delegation     text,
  activities     text[] NOT NULL DEFAULT '{}',   -- vegetables, olives, fruits, grains
  favorite_crops text[] NOT NULL DEFAULT '{}',
  farm_area_ha   numeric(8,2),
  avatar_url     text,
  notify_prices  boolean NOT NULL DEFAULT true,
  notify_weather boolean NOT NULL DEFAULT true,
  language       text NOT NULL DEFAULT 'ar-TN',
  terms_accepted_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Markets a user follows (the heart on a market card, the chips at sign-up).
CREATE TABLE user_markets (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  market_id    uuid NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  position     int NOT NULL DEFAULT 0,          -- 0 = the user's main market
  PRIMARY KEY (user_id, market_id)
);

-- Buyers describe what they buy so workers can find them.
CREATE TABLE buyer_profiles (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company      text,
  crops        text[] NOT NULL DEFAULT '{}',
  regions      text[] NOT NULL DEFAULT '{}',
  verified     boolean NOT NULL DEFAULT false
);

CREATE TABLE cooperatives (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  governorate  text,
  join_code    text NOT NULL UNIQUE,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE coop_members (
  coop_id      uuid NOT NULL REFERENCES cooperatives(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         text NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  -- A member decides whether her harvest counts in the cooperative's pooled totals.
  share_totals boolean NOT NULL DEFAULT true,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (coop_id, user_id)
);

-- A physical HASSADA cart, paired with the phone over Bluetooth.
CREATE TABLE carts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coop_id        uuid REFERENCES cooperatives(id) ON DELETE SET NULL,
  ble_id         text NOT NULL UNIQUE,
  name           text NOT NULL DEFAULT 'HASSADA',
  capacity_kg    numeric(8,3) NOT NULL DEFAULT 40,
  last_reading   jsonb,
  last_reading_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- A harvest entry: either one weighing on the cart (the batch slip) or a harvest typed in by hand
-- on the "add a harvest" screen. The id may be made on the phone so entries can be saved offline.
CREATE TABLE batches (
  id                uuid PRIMARY KEY,
  owner_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_id           uuid REFERENCES carts(id) ON DELETE SET NULL,
  crop              text NOT NULL,
  quality           text NOT NULL DEFAULT 'good' CHECK (quality IN ('excellent','good','medium')),
  field             text,
  gross_kg          numeric(10,3) NOT NULL CHECK (gross_kg >= 0),
  tare_kg           numeric(10,3) NOT NULL DEFAULT 0 CHECK (tare_kg >= 0),
  net_kg            numeric(10,3) GENERATED ALWAYS AS (gross_kg - tare_kg) STORED,
  source            text NOT NULL DEFAULT 'cart' CHECK (source IN ('cart','manual')),
  corners_kg        numeric(8,3)[],
  recorded_at       timestamptz NOT NULL,       -- harvest date and time
  note              text,
  client_updated_at timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  CHECK (gross_kg >= tare_kg)
);
CREATE INDEX batches_owner_updated ON batches (owner_id, updated_at);

CREATE TABLE listings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coop_id          uuid REFERENCES cooperatives(id) ON DELETE CASCADE,
  market_id        uuid REFERENCES markets(id) ON DELETE SET NULL,
  crop             text NOT NULL,
  quality          text NOT NULL DEFAULT 'good' CHECK (quality IN ('excellent','good','medium')),
  quantity_kg      numeric(10,3) NOT NULL CHECK (quantity_kg > 0),
  asking_price_tnd numeric(8,3) CHECK (asking_price_tnd > 0),
  governorate      text,
  description      text,
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reserved','sold','closed')),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listings_open ON listings (status, crop, governorate);

CREATE TABLE listing_batches (
  listing_id   uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  batch_id     uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  PRIMARY KEY (listing_id, batch_id)
);

CREATE TABLE offers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id     uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  buyer_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  price_tnd      numeric(8,3) NOT NULL CHECK (price_tnd > 0),
  quantity_kg    numeric(10,3) NOT NULL CHECK (quantity_kg > 0),
  message        text,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','withdrawn')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  responded_at   timestamptz
);

-- Created when the seller accepts an offer; final once the buyer confirms.
CREATE TABLE transactions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id       uuid NOT NULL UNIQUE REFERENCES offers(id) ON DELETE CASCADE,
  listing_id     uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  seller_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buyer_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crop           text NOT NULL,
  quantity_kg    numeric(10,3) NOT NULL,
  price_tnd      numeric(8,3) NOT NULL,
  total_tnd      numeric(12,3) GENERATED ALWAYS AS (round(quantity_kg * price_tnd, 3)) STORED,
  status         text NOT NULL DEFAULT 'awaiting_buyer' CHECK (status IN ('awaiting_buyer','confirmed','cancelled')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  confirmed_at   timestamptz
);

-- A signed receipt for a batch (batch slip) or a confirmed sale.
CREATE TABLE receipts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id       uuid REFERENCES batches(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES transactions(id) ON DELETE CASCADE,
  code           text NOT NULL UNIQUE,
  payload        jsonb NOT NULL,
  signature      text NOT NULL,
  revoked_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (batch_id IS NOT NULL OR transaction_id IS NOT NULL)
);

CREATE TABLE deliveries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id  uuid NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE CASCADE,
  pickup_place    text NOT NULL,
  dropoff_place   text NOT NULL,
  scheduled_for   timestamptz NOT NULL,
  driver_name     text,
  driver_phone    text,
  status          text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','picked_up','delivered','cancelled')),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Daily wholesale prices per market, crop and quality: lowest, average and highest per kg.
CREATE TABLE market_prices (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id      uuid NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  crop           text NOT NULL REFERENCES crops(key),
  quality        text NOT NULL DEFAULT 'medium' CHECK (quality IN ('excellent','good','medium')),
  price_min      numeric(8,3) NOT NULL CHECK (price_min > 0),
  price_avg      numeric(8,3) NOT NULL CHECK (price_avg >= price_min),
  price_max      numeric(8,3) NOT NULL CHECK (price_max >= price_avg),
  price_date     date NOT NULL,
  source         text NOT NULL DEFAULT 'manual',
  UNIQUE (market_id, crop, quality, price_date)
);

-- Farming tips: a card on the home screen and a full article with steps.
CREATE TABLE tips (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crop           text,
  months         int[] NOT NULL DEFAULT '{1,2,3,4,5,6,7,8,9,10,11,12}',
  title_ar       text NOT NULL,
  intro_ar       text,
  steps_ar       text[] NOT NULL DEFAULT '{}',
  card_title_ar  text,
  card_body_ar   text,
  image_url      text,
  read_minutes   int NOT NULL DEFAULT 2,
  published_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE saved_tips (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tip_id       uuid NOT NULL REFERENCES tips(id) ON DELETE CASCADE,
  saved_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tip_id)
);

-- The alerts feed (التنبيهات). link tells the app which screen to open.
CREATE TABLE notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         text NOT NULL CHECK (type IN ('price','weather','market','tip','favorite','offer','sale','delivery')),
  title_ar     text NOT NULL,
  body_ar      text,
  link         jsonb,
  dedupe_key   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  read_at      timestamptz,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX notifications_user ON notifications (user_id, created_at DESC);
