-- Tam store: catalogue, currencies, wallets, orders and receipts.
-- The app reaches these tables only from the server. Row level security is on
-- with no policies, so the public Supabase API can read and write nothing.

create table categories (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  sort int not null default 0
);

create table products (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null,
  category_id text not null references categories (id),
  tagline_ar text,
  tagline_en text,
  featured_rank int,
  sort int not null default 0,
  in_stock boolean not null default true,
  active boolean not null default true
);
create index products_category on products (category_id, sort);

-- One row per price: how it is delivered and for how long.
create table product_options (
  id bigint generated always as identity primary key,
  product_id text not null references products (id) on delete cascade,
  delivery text not null check (delivery in ('shared', 'email')),
  months int not null check (months between 1 and 24),
  price_sar numeric(10, 2) not null check (price_sar > 0),
  active boolean not null default true,
  unique (product_id, delivery, months)
);

-- Yemen appears twice: Sanaa and Aden have different exchange rates.
create table regions (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  symbol_ar text not null,
  symbol_en text not null,
  decimals int not null check (decimals between 0 and 3),
  rate numeric(14, 6) check (rate > 0), -- units of this currency for 1 SAR
  sort int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table wallets (
  id bigint generated always as identity primary key,
  name text not null,
  account_number text not null,
  account_name text,
  region_ids text[] not null check (cardinality(region_ids) > 0),
  sort int not null default 0,
  active boolean not null default true
);

create type order_status as enum (
  'awaiting_payment', 'reviewing', 'rejected', 'underpaid', 'activating',
  'delivered', 'cancelled', 'expired'
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  status order_status not null default 'awaiting_payment',
  lang text not null default 'ar' check (lang in ('ar', 'en')),
  -- What was bought, copied so later catalogue edits do not change old orders.
  product_id text not null references products (id),
  product_name text not null,
  delivery text not null check (delivery in ('shared', 'email')),
  months int not null,
  price_sar numeric(10, 2) not null,
  -- Exchange rates when the order was made. They hold until expires_at.
  rates jsonb not null,
  region_id text references regions (id),
  amount numeric(14, 3),
  amount_received numeric(14, 3),
  wallet_id bigint references wallets (id),
  customer_phone text,
  customer_email text,
  notify_consent boolean not null default false,
  user_id uuid,
  review_note text,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index orders_status on orders (status, created_at);
create index orders_user on orders (user_id, created_at desc) where user_id is not null;
create index orders_ip on orders (ip_hash, created_at);

create table receipts (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders (id) on delete cascade,
  storage_key text not null unique,
  tx_number text not null,
  wallet_id bigint not null references wallets (id),
  region_id text not null references regions (id),
  amount numeric(14, 3) not null,
  submitted_at timestamptz not null default now()
);
create index receipts_order on receipts (order_id, submitted_at desc);
create index receipts_tx on receipts (tx_number);

create table order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders (id) on delete cascade,
  actor text not null,
  type text not null,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index order_events_order on order_events (order_id, at);

alter table categories enable row level security;
alter table products enable row level security;
alter table product_options enable row level security;
alter table regions enable row level security;
alter table wallets enable row level security;
alter table orders enable row level security;
alter table receipts enable row level security;
alter table order_events enable row level security;

-- Supabase only: a private bucket for receipt pictures.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false)
    on conflict (id) do nothing;
  end if;
end $$;
