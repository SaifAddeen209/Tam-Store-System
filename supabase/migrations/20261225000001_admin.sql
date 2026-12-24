-- Admin panel: staff, shared accounts, subscriptions, notifications and the audit log.

create type staff_role as enum ('manager', 'reviewer', 'activator');

create table staff (
  id bigint generated always as identity primary key,
  name text not null,
  email text not null unique check (email = lower(email)),
  role staff_role not null,
  active boolean not null default true,
  password_hash text,
  invite_hash text unique,
  invite_expires_at timestamptz,
  telegram_chat_id bigint,
  created_at timestamptz not null default now()
);

create table staff_sessions (
  token_hash text primary key,
  staff_id bigint not null references staff (id) on delete cascade,
  expires_at timestamptz not null
);
create index staff_sessions_staff on staff_sessions (staff_id);

create table login_attempts (key text not null, at timestamptz not null default now());
create index login_attempts_key on login_attempts (key, at);

create table audit_log (
  id bigint generated always as identity primary key,
  staff_id bigint references staff (id),
  action text not null,
  target text,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index audit_log_at on audit_log (at desc);

-- A supplier account that several customers use. `secret` is encrypted by the app.
create table accounts (
  id bigint generated always as identity primary key,
  product_id text not null references products (id),
  label text not null unique,
  secret text not null,
  seats int not null check (seats between 1 and 100),
  supplier_ends_on date,
  status text not null default 'active' check (status in ('active', 'banned', 'retired')),
  created_at timestamptz not null default now()
);
create index accounts_product on accounts (product_id);

-- What a customer holds. Its end date belongs to the customer, never to the account.
create table subscriptions (
  id bigint generated always as identity primary key,
  product_id text not null references products (id),
  product_name text not null,
  delivery text not null check (delivery in ('shared', 'email')),
  account_id bigint references accounts (id),
  seat_note text, -- encrypted
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  -- What the current term cost, to price the days used.
  price_sar numeric(10, 2) not null,
  price_days int not null check (price_days > 0),
  lang text not null,
  customer_phone text,
  customer_email text,
  telegram_chat_id bigint,
  last_order_id uuid not null references orders (id),
  waiting_since timestamptz, -- lost its seat and none was free
  problem_at timestamptz,    -- the customer says the account does not work
  released_at timestamptz    -- ended, removed from the account, seat free again
);
create index subscriptions_account on subscriptions (account_id) where released_at is null;
create index subscriptions_ends on subscriptions (ends_at) where released_at is null;

create table subscription_moves (
  id bigint generated always as identity primary key,
  batch uuid not null,
  subscription_id bigint not null references subscriptions (id),
  from_account bigint references accounts (id),
  to_account bigint references accounts (id),
  reason text not null,
  staff_id bigint not null references staff (id),
  at timestamptz not null default now(),
  undone_at timestamptz
);
create index subscription_moves_batch on subscription_moves (batch);
create index subscription_moves_sub on subscription_moves (subscription_id);

alter table orders
  add column kind text not null default 'new' check (kind in ('new', 'renewal', 'replacement')),
  add column term_days int check (term_days > 0),
  add column subscription_id bigint references subscriptions (id),
  add column telegram_chat_id bigint;
update orders set term_days = months * 30;
alter table orders alter column term_days set not null;
create index orders_subscription on orders (subscription_id) where subscription_id is not null;
-- One unfinished renewal or replacement for each subscription.
create unique index orders_one_follow_up on orders (subscription_id)
  where kind <> 'new' and status in ('awaiting_payment', 'reviewing', 'rejected', 'underpaid', 'activating');

-- Messages wait here, so a slow Telegram never slows an order.
create table outbox (
  id bigint generated always as identity primary key,
  chat_id bigint not null,
  body text not null,
  dedupe text not null unique,
  due_at timestamptz not null default now(),
  tries int not null default 0,
  sent_at timestamptz,
  failed_at timestamptz
);
create index outbox_due on outbox (due_at) where sent_at is null and failed_at is null;

alter table staff enable row level security;
alter table staff_sessions enable row level security;
alter table login_attempts enable row level security;
alter table audit_log enable row level security;
alter table accounts enable row level security;
alter table subscriptions enable row level security;
alter table subscription_moves enable row level security;
alter table outbox enable row level security;
