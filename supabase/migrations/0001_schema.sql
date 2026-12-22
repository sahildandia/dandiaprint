-- SahilPrint schema
create extension if not exists "pgcrypto";

-- Enums
create type user_role as enum ('customer','shopkeeper','admin');
create type shop_status as enum ('pending','approved','rejected','suspended');
create type color_mode as enum ('bw','color');
create type sides_mode as enum ('single','double');
create type orientation_mode as enum ('portrait','landscape');
create type order_status as enum (
  'pending_payment','payment_failed','paid','queued','sent_to_agent','printing',
  'ready_for_collection','collected','print_failed','cancelled','refund_initiated','refunded');
create type job_status as enum (
  'queued','sent_to_agent','accepted_by_spooler','printing','printed_unconfirmed','completed','failed','cancelled');
create type payment_status as enum ('created','authorized','captured','failed','refunded');
create type refund_status as enum ('initiated','processed','failed');

-- Helpers
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- profiles
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role user_role not null default 'customer',
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_upd before update on profiles for each row execute function set_updated_at();

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare r user_role;
begin
  -- admin can never be self-assigned; only customer/shopkeeper via signup metadata
  r := case when new.raw_user_meta_data->>'role' = 'shopkeeper' then 'shopkeeper'::user_role else 'customer'::user_role end;
  insert into profiles(id, full_name, role) values (new.id, new.raw_user_meta_data->>'full_name', r);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin' and not suspended) $$;

-- shops
create table shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  description text,
  address text not null,
  city text not null,
  pincode text,
  phone text not null,
  latitude double precision,
  longitude double precision,
  status shop_status not null default 'pending',
  accepting_orders boolean not null default true,
  auto_print_paused boolean not null default false,
  commission_percent numeric(5,2) check (commission_percent between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shops_owner_idx on shops(owner_id);
create index shops_status_city_idx on shops(status, city);
create trigger trg_shops_upd before update on shops for each row execute function set_updated_at();

-- shop_pricing: price per page per (color, paper size, sides)
create table shop_pricing (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  color color_mode not null,
  paper_size text not null check (paper_size in ('A4','A3','A5','Letter','Legal')),
  sides sides_mode not null,
  price_per_page_paise integer not null check (price_per_page_paise >= 0),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, color, paper_size, sides)
);
create trigger trg_pricing_upd before update on shop_pricing for each row execute function set_updated_at();

-- print_agents
create table print_agents (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null default 'Shop PC',
  token_hash text unique,              -- sha256 of long-lived agent token
  pairing_code_hash text,              -- one-time pairing code (sha256)
  pairing_expires_at timestamptz,
  last_heartbeat_at timestamptz,
  agent_version text,
  revoked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index print_agents_shop_idx on print_agents(shop_id);
create trigger trg_agents_upd before update on print_agents for each row execute function set_updated_at();

-- shop_printers
create table shop_printers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  agent_id uuid references print_agents(id) on delete set null,
  system_name text not null,
  display_name text,
  supports_color boolean not null default false,
  supports_duplex boolean not null default false,
  paper_sizes text[] not null default '{A4}',
  is_default boolean not null default false,
  online boolean not null default false,
  last_status text,
  last_status_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, system_name)
);
create trigger trg_printers_upd before update on shop_printers for each row execute function set_updated_at();

-- documents (uploaded PDFs, private bucket 'documents')
create table documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  storage_path text not null unique,
  original_name text not null,
  size_bytes bigint not null check (size_bytes > 0),
  page_count integer not null check (page_count > 0),
  sha256 text,
  delete_after timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index documents_owner_idx on documents(owner_id);
create index documents_cleanup_idx on documents(delete_after) where deleted_at is null;

-- orders
create sequence order_seq start 100001;
create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('SP-' || nextval('order_seq')),
  customer_id uuid not null references profiles(id),
  shop_id uuid not null references shops(id),
  status order_status not null default 'pending_payment',
  subtotal_paise integer not null check (subtotal_paise >= 0),
  platform_fee_paise integer not null default 0 check (platform_fee_paise >= 0),
  total_paise integer not null check (total_paise >= 0),
  shop_earning_paise integer not null default 0,
  commission_paise integer not null default 0,
  collection_pin text not null default lpad((floor(random()*10000))::int::text, 4, '0'),
  razorpay_order_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  collected_at timestamptz
);
create index orders_customer_idx on orders(customer_id, created_at desc);
create index orders_shop_idx on orders(shop_id, status, created_at desc);
create trigger trg_orders_upd before update on orders for each row execute function set_updated_at();

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  document_id uuid not null references documents(id),
  color color_mode not null,
  paper_size text not null,
  sides sides_mode not null,
  orientation orientation_mode not null default 'portrait',
  copies integer not null check (copies between 1 and 100),
  page_range text,                     -- null = all pages, else "1-3,5"
  pages_printed integer not null check (pages_printed > 0),
  price_per_page_paise integer not null,
  line_total_paise integer not null,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on order_items(order_id);

-- print_jobs (one per order item; unique key prevents duplicates)
create table print_jobs (
  id uuid primary key default gen_random_uuid(),
  job_no text not null unique default ('PJ-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  order_id uuid not null references orders(id) on delete cascade,
  order_item_id uuid not null unique references order_items(id) on delete cascade, -- duplicate prevention
  shop_id uuid not null references shops(id),
  printer_id uuid references shop_printers(id) on delete set null,
  agent_id uuid references print_agents(id) on delete set null,
  status job_status not null default 'queued',
  attempts integer not null default 0,
  last_error text,
  spooler_job_id text,
  sent_at timestamptz,
  accepted_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index print_jobs_shop_status_idx on print_jobs(shop_id, status);
create index print_jobs_order_idx on print_jobs(order_id);
create trigger trg_jobs_upd before update on print_jobs for each row execute function set_updated_at();

-- payments
create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  razorpay_order_id text not null,
  razorpay_payment_id text unique,
  status payment_status not null default 'created',
  amount_paise integer not null,
  method text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on payments(order_id);
create trigger trg_payments_upd before update on payments for each row execute function set_updated_at();

-- webhook events (idempotency)
create table webhook_events (
  event_id text primary key,
  event_type text not null,
  payload jsonb not null,
  processed_at timestamptz not null default now()
);

create table refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  payment_id uuid not null references payments(id),
  razorpay_refund_id text unique,
  amount_paise integer not null check (amount_paise > 0),
  reason text,
  status refund_status not null default 'initiated',
  initiated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_refunds_upd before update on refunds for each row execute function set_updated_at();

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  body text,
  order_id uuid references orders(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications(user_id, created_at desc);

create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into platform_settings(key, value) values
  ('platform_fee_paise', '200'),
  ('default_commission_percent', '10'),
  ('document_retention_hours', '48'),
  ('max_file_mb', '25'),
  ('max_pages_per_file', '500');

create table audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb,
  created_at timestamptz not null default now()
);

create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);

-- Order status events (history timeline)
create table order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders(id) on delete cascade,
  status order_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index order_events_idx on order_events(order_id, created_at);

create or replace function log_order_status() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into order_events(order_id, status) values (new.id, new.status);
  end if;
  return new;
end $$;
create trigger trg_order_events after insert or update of status on orders for each row execute function log_order_status();

-- Ownership helper
create or replace function owns_shop(sid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from shops where id = sid and owner_id = auth.uid()) $$;

-- ===== RLS =====
alter table profiles enable row level security;
alter table shops enable row level security;
alter table shop_pricing enable row level security;
alter table print_agents enable row level security;
alter table shop_printers enable row level security;
alter table documents enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table print_jobs enable row level security;
alter table payments enable row level security;
alter table webhook_events enable row level security;
alter table refunds enable row level security;
alter table notifications enable row level security;
alter table platform_settings enable row level security;
alter table audit_logs enable row level security;
alter table rate_limits enable row level security;
alter table order_events enable row level security;

-- profiles: self read/update (role & suspended protected by trigger), admin all
create policy profiles_self_read on profiles for select using (id = auth.uid() or is_admin());
create policy profiles_self_update on profiles for update using (id = auth.uid() or is_admin());
create or replace function protect_profile_cols() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.role := old.role; new.suspended := old.suspended;
  end if;
  return new;
end $$;
create trigger trg_profile_protect before update on profiles for each row execute function protect_profile_cols();

-- shops: approved are public; owner & admin full
create policy shops_public_read on shops for select using (status = 'approved' or owner_id = auth.uid() or is_admin());
create policy shops_owner_insert on shops for insert with check (
  owner_id = auth.uid() and status = 'pending'
  and exists(select 1 from profiles where id = auth.uid() and role = 'shopkeeper' and not suspended));
create policy shops_owner_update on shops for update using (owner_id = auth.uid() or is_admin());
create or replace function protect_shop_cols() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.status := old.status; new.commission_percent := old.commission_percent; new.owner_id := old.owner_id;
  end if;
  return new;
end $$;
create trigger trg_shop_protect before update on shops for each row execute function protect_shop_cols();

create policy pricing_read on shop_pricing for select using (
  exists(select 1 from shops s where s.id = shop_id and (s.status='approved' or s.owner_id = auth.uid())) or is_admin());
create policy pricing_write on shop_pricing for all using (owns_shop(shop_id) or is_admin()) with check (owns_shop(shop_id) or is_admin());

create policy agents_read on print_agents for select using (owns_shop(shop_id) or is_admin());
create policy agents_write on print_agents for all using (owns_shop(shop_id) or is_admin()) with check (owns_shop(shop_id) or is_admin());
-- token_hash never needs to reach clients:
revoke select (token_hash, pairing_code_hash) on print_agents from anon, authenticated;

create policy printers_read on shop_printers for select using (owns_shop(shop_id) or is_admin());
create policy printers_update on shop_printers for update using (owns_shop(shop_id) or is_admin());

create policy documents_read on documents for select using (owner_id = auth.uid() or owns_shop(shop_id) or is_admin());
create policy documents_insert on documents for insert with check (owner_id = auth.uid());

create policy orders_read on orders for select using (customer_id = auth.uid() or owns_shop(shop_id) or is_admin());
-- all order writes happen on the server with the service role.

create policy items_read on order_items for select using (
  exists(select 1 from orders o where o.id = order_id and (o.customer_id = auth.uid() or owns_shop(o.shop_id) or is_admin())));
create policy jobs_read on print_jobs for select using (
  exists(select 1 from orders o where o.id = order_id and (o.customer_id = auth.uid() or owns_shop(o.shop_id) or is_admin())));
create policy payments_read on payments for select using (
  exists(select 1 from orders o where o.id = order_id and (o.customer_id = auth.uid() or is_admin())));
create policy refunds_read on refunds for select using (
  exists(select 1 from orders o where o.id = order_id and (o.customer_id = auth.uid() or is_admin())));
create policy notif_read on notifications for select using (user_id = auth.uid());
create policy notif_update on notifications for update using (user_id = auth.uid());
create policy settings_read on platform_settings for select using (true);
create policy settings_admin on platform_settings for all using (is_admin()) with check (is_admin());
create policy audit_admin on audit_logs for select using (is_admin());
create policy events_read on order_events for select using (
  exists(select 1 from orders o where o.id = order_id and (o.customer_id = auth.uid() or owns_shop(o.shop_id) or is_admin())));

-- Realtime
alter publication supabase_realtime add table orders, print_jobs, notifications, print_agents;

-- Storage: private bucket; customers upload into their own folder <uid>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;
create policy "docs_upload_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "docs_read_own" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
-- Agents and shopkeepers get files via short-lived signed URLs minted server-side.
