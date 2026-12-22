-- SahilPrint schema (hardened + server-guarded RPCs for full functionality with or without service_role)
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
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role user_role not null default 'customer',
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_upd before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.user_role;
begin
  -- admin can never be self-assigned; only customer/shopkeeper via signup metadata
  r := case when new.raw_user_meta_data->>'role' = 'shopkeeper'
    then 'shopkeeper'::public.user_role
    else 'customer'::public.user_role end;
  insert into public.profiles(id, full_name, role)
  values (new.id, new.raw_user_meta_data->>'full_name', r);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and not suspended
  )
$$;

-- shops
create table public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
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
create index shops_owner_idx on public.shops(owner_id);
create index shops_status_city_idx on public.shops(status, city);
create trigger trg_shops_upd before update on public.shops
  for each row execute function public.set_updated_at();

-- shop_pricing: price per page per (color, paper size, sides)
create table public.shop_pricing (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  color color_mode not null,
  paper_size text not null check (paper_size in ('A4','A3','A5','Letter','Legal')),
  sides sides_mode not null,
  price_per_page_paise integer not null check (price_per_page_paise >= 0),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, color, paper_size, sides)
);
create trigger trg_pricing_upd before update on public.shop_pricing
  for each row execute function public.set_updated_at();

-- print_agents
create table public.print_agents (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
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
create index print_agents_shop_idx on public.print_agents(shop_id);
create trigger trg_agents_upd before update on public.print_agents
  for each row execute function public.set_updated_at();

-- shop_printers
create table public.shop_printers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  agent_id uuid references public.print_agents(id) on delete set null,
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
create index shop_printers_agent_idx on public.shop_printers(agent_id);
create trigger trg_printers_upd before update on public.shop_printers
  for each row execute function public.set_updated_at();

-- documents (uploaded PDFs, private bucket 'documents')
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  storage_path text not null unique,
  original_name text not null,
  size_bytes bigint not null check (size_bytes > 0),
  page_count integer not null check (page_count > 0),
  sha256 text,
  delete_after timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index documents_owner_idx on public.documents(owner_id);
create index documents_shop_idx on public.documents(shop_id);
create index documents_cleanup_idx on public.documents(delete_after) where deleted_at is null;

-- orders
create sequence public.order_seq start 100001;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('SP-' || nextval('public.order_seq')),
  customer_id uuid not null references public.profiles(id),
  shop_id uuid not null references public.shops(id),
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
create index orders_customer_idx on public.orders(customer_id, created_at desc);
create index orders_shop_idx on public.orders(shop_id, status, created_at desc);
create trigger trg_orders_upd before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  document_id uuid not null references public.documents(id),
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
create index order_items_order_idx on public.order_items(order_id);
create index order_items_document_idx on public.order_items(document_id);

-- print_jobs (one per order item; unique key prevents duplicates)
create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  job_no text not null unique default ('PJ-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null unique references public.order_items(id) on delete cascade, -- duplicate prevention
  shop_id uuid not null references public.shops(id),
  printer_id uuid references public.shop_printers(id) on delete set null,
  agent_id uuid references public.print_agents(id) on delete set null,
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
create index print_jobs_shop_status_idx on public.print_jobs(shop_id, status);
create index print_jobs_order_idx on public.print_jobs(order_id);
create index print_jobs_printer_idx on public.print_jobs(printer_id);
create index print_jobs_agent_idx on public.print_jobs(agent_id);
create trigger trg_jobs_upd before update on public.print_jobs
  for each row execute function public.set_updated_at();

-- payments
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  razorpay_order_id text not null,
  razorpay_payment_id text unique,
  status payment_status not null default 'created',
  amount_paise integer not null,
  method text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments(order_id);
create trigger trg_payments_upd before update on public.payments
  for each row execute function public.set_updated_at();

-- webhook events (idempotency)
create table public.webhook_events (
  event_id text primary key,
  event_type text not null,
  payload jsonb not null,
  processed_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_id uuid not null references public.payments(id),
  razorpay_refund_id text unique,
  amount_paise integer not null check (amount_paise > 0),
  reason text,
  status refund_status not null default 'initiated',
  initiated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index refunds_order_idx on public.refunds(order_id);
create index refunds_payment_idx on public.refunds(payment_id);
create index refunds_initiated_by_idx on public.refunds(initiated_by);
create trigger trg_refunds_upd before update on public.refunds
  for each row execute function public.set_updated_at();

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  order_id uuid references public.orders(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_order_idx on public.notifications(order_id);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings(key, value) values
  ('platform_fee_paise', '200'),
  ('default_commission_percent', '10'),
  ('document_retention_hours', '48'),
  ('max_file_mb', '25'),
  ('max_pages_per_file', '500')
on conflict (key) do nothing;

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);

-- Server-only hashed secrets (never readable or writable by anon/authenticated)
create table public.server_secrets (
  name text primary key,
  hash text not null,
  created_at timestamptz not null default now()
);

-- Order status events (history timeline)
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  status order_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index order_events_idx on public.order_events(order_id, created_at);

create or replace function public.log_order_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_events(order_id, status) values (new.id, new.status);
  end if;
  return new;
end $$;
create trigger trg_order_events after insert or update of status on public.orders
  for each row execute function public.log_order_status();

-- Ownership helper
create or replace function public.owns_shop(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from public.shops
    where id = sid and owner_id = (select auth.uid())
  )
$$;

-- Server secret verifier (internal only — never callable via API)
create or replace function public.verify_server_secret(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_secret is not null and exists(
    select 1 from public.server_secrets
    where name = 'internal_rpc'
      and hash = encode(pg_catalog.sha256(convert_to(p_secret, 'UTF8')), 'hex')
  )
$$;
revoke all on function public.verify_server_secret(text) from public, anon, authenticated;

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.shop_pricing enable row level security;
alter table public.print_agents enable row level security;
alter table public.shop_printers enable row level security;
alter table public.documents enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.print_jobs enable row level security;
alter table public.payments enable row level security;
alter table public.webhook_events enable row level security;
alter table public.refunds enable row level security;
alter table public.notifications enable row level security;
alter table public.platform_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.rate_limits enable row level security;
alter table public.server_secrets enable row level security;
alter table public.order_events enable row level security;

revoke all on public.server_secrets from anon, authenticated;
create policy server_secrets_none on public.server_secrets for select using (false);

-- profiles: self read/update (role & suspended protected by trigger), admin all
create policy profiles_self_read on public.profiles for select
  using (id = (select auth.uid()) or public.is_admin());
create policy profiles_self_update on public.profiles for update
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

create or replace function public.protect_profile_cols() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    new.role := old.role;
    new.suspended := old.suspended;
  end if;
  return new;
end $$;
create trigger trg_profile_protect before update on public.profiles
  for each row execute function public.protect_profile_cols();

-- shops: approved are public; owner & admin full
create policy shops_public_read on public.shops for select
  using (status = 'approved' or owner_id = (select auth.uid()) or public.is_admin());
create policy shops_owner_insert on public.shops for insert with check (
  owner_id = (select auth.uid()) and status = 'pending'
  and exists(
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'shopkeeper' and not suspended
  )
);
create policy shops_owner_update on public.shops for update
  using (owner_id = (select auth.uid()) or public.is_admin())
  with check (owner_id = (select auth.uid()) or public.is_admin());

create or replace function public.protect_shop_cols() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    new.status := old.status;
    new.commission_percent := old.commission_percent;
    new.owner_id := old.owner_id;
  end if;
  return new;
end $$;
create trigger trg_shop_protect before update on public.shops
  for each row execute function public.protect_shop_cols();

create policy pricing_read on public.shop_pricing for select using (
  exists(
    select 1 from public.shops s
    where s.id = shop_id and (s.status = 'approved' or s.owner_id = (select auth.uid()))
  ) or public.is_admin()
);
create policy pricing_write on public.shop_pricing for all
  using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());

create policy agents_read on public.print_agents for select
  using (public.owns_shop(shop_id) or public.is_admin());
create policy agents_write on public.print_agents for all
  using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());
-- token_hash never needs to reach clients:
revoke select (token_hash, pairing_code_hash) on public.print_agents from anon, authenticated;

create policy printers_read on public.shop_printers for select
  using (public.owns_shop(shop_id) or public.is_admin());
create policy printers_update on public.shop_printers for update
  using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());

create policy documents_read on public.documents for select
  using (owner_id = (select auth.uid()) or public.owns_shop(shop_id) or public.is_admin());
create policy documents_insert on public.documents for insert
  with check (owner_id = (select auth.uid()));

create policy orders_read on public.orders for select
  using (customer_id = (select auth.uid()) or public.owns_shop(shop_id) or public.is_admin());

create policy items_read on public.order_items for select using (
  exists(
    select 1 from public.orders o
    where o.id = order_id and (o.customer_id = (select auth.uid()) or public.owns_shop(o.shop_id) or public.is_admin())
  )
);
create policy jobs_read on public.print_jobs for select using (
  exists(
    select 1 from public.orders o
    where o.id = order_id and (o.customer_id = (select auth.uid()) or public.owns_shop(o.shop_id) or public.is_admin())
  )
);
create policy payments_read on public.payments for select using (
  exists(
    select 1 from public.orders o
    where o.id = order_id and (o.customer_id = (select auth.uid()) or public.owns_shop(o.shop_id) or public.is_admin())
  )
);
create policy refunds_read on public.refunds for select using (
  exists(
    select 1 from public.orders o
    where o.id = order_id and (o.customer_id = (select auth.uid()) or public.owns_shop(o.shop_id) or public.is_admin())
  )
);
create policy notif_read on public.notifications for select
  using (user_id = (select auth.uid()));
create policy notif_update on public.notifications for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy settings_read on public.platform_settings for select using (true);
create policy settings_admin on public.platform_settings for all
  using (public.is_admin()) with check (public.is_admin());
create policy audit_admin on public.audit_logs for select using (public.is_admin());
create policy webhook_events_admin on public.webhook_events for select using (public.is_admin());
create policy rate_limits_admin on public.rate_limits for select using (public.is_admin());

create policy events_read on public.order_events for select using (
  exists(
    select 1 from public.orders o
    where o.id = order_id and (o.customer_id = (select auth.uid()) or public.owns_shop(o.shop_id) or public.is_admin())
  )
);

-- ===== Privileged RPCs =====

-- 1. Rate limiting
create or replace function public.rpc_check_rate_limit(p_key text, p_limit int, p_window_sec int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_win timestamptz;
  v_count int;
begin
  if p_window_sec < 1 then return false; end if;
  v_win := to_timestamp(floor(extract(epoch from now()) / p_window_sec) * p_window_sec);
  insert into public.rate_limits(key, window_start, count)
  values (p_key, v_win, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end $$;
revoke all on function public.rpc_check_rate_limit(text, int, int) from public;
grant execute on function public.rpc_check_rate_limit(text, int, int) to anon, authenticated;

-- 2. Audit log
create or replace function public.rpc_log_audit(
  p_action text,
  p_entity text default null,
  p_entity_id text default null,
  p_meta jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if (select auth.uid()) is null then return; end if;
  insert into public.audit_logs(actor_id, action, entity, entity_id, meta)
  values ((select auth.uid()), p_action, p_entity, p_entity_id, p_meta);
end $$;
revoke all on function public.rpc_log_audit(text, text, text, jsonb) from public;
grant execute on function public.rpc_log_audit(text, text, text, jsonb) to authenticated;

-- 3. Order creation (server-secret guarded)
create or replace function public.rpc_create_order(
  p_server_secret text,
  p_shop_id uuid,
  p_subtotal_paise int,
  p_platform_fee_paise int,
  p_total_paise int,
  p_commission_paise int,
  p_shop_earning_paise int,
  p_gateway_order_id text,
  p_items jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_item jsonb;
  v_doc_id uuid;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  if v_uid is null or exists(select 1 from public.profiles where id = v_uid and suspended) then
    raise exception 'Unauthorized';
  end if;
  if not exists(select 1 from public.shops where id = p_shop_id and status = 'approved' and accepting_orders) then
    raise exception 'Shop is not accepting orders';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'No items';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_doc_id := (v_item->>'document_id')::uuid;
    if not exists(
      select 1 from public.documents
      where id = v_doc_id and owner_id = v_uid and shop_id = p_shop_id and deleted_at is null
    ) then
      raise exception 'Document not found';
    end if;
  end loop;

  insert into public.orders(
    customer_id, shop_id, subtotal_paise, platform_fee_paise, total_paise,
    commission_paise, shop_earning_paise, razorpay_order_id
  ) values (
    v_uid, p_shop_id, p_subtotal_paise, p_platform_fee_paise, p_total_paise,
    p_commission_paise, p_shop_earning_paise, p_gateway_order_id
  ) returning * into v_order;

  insert into public.order_items(
    order_id, document_id, color, paper_size, sides, orientation,
    copies, page_range, pages_printed, price_per_page_paise, line_total_paise
  )
  select
    v_order.id,
    (x->>'document_id')::uuid,
    (x->>'color')::public.color_mode,
    x->>'paper_size',
    (x->>'sides')::public.sides_mode,
    coalesce((x->>'orientation')::public.orientation_mode, 'portrait'::public.orientation_mode),
    (x->>'copies')::int,
    nullif(x->>'page_range', ''),
    (x->>'pages_printed')::int,
    (x->>'price_per_page_paise')::int,
    (x->>'line_total_paise')::int
  from jsonb_array_elements(p_items) as x;

  insert into public.payments(order_id, razorpay_order_id, amount_paise, status)
  values (v_order.id, p_gateway_order_id, p_total_paise, 'created');

  return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no);
end $$;
revoke all on function public.rpc_create_order(text, uuid, int, int, int, int, int, text, jsonb) from public;
grant execute on function public.rpc_create_order(text, uuid, int, int, int, int, int, text, jsonb) to authenticated;

-- 4. Test payment completion (server-secret guarded + test_ord_% only)
create or replace function public.rpc_complete_test_payment(
  p_server_secret text,
  p_order_id uuid,
  p_outcome text,
  p_method text default 'test_upi'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_shop_owner uuid;
  v_pay_id text;
  v_won uuid;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.customer_id <> v_uid then
    raise exception 'Order not found';
  end if;
  if v_order.razorpay_order_id is null or v_order.razorpay_order_id not like 'test_ord_%' then
    raise exception 'Not a test order';
  end if;

  if p_outcome = 'failed' then
    update public.payments
      set status = 'failed', failure_reason = 'Simulated test payment failure'
      where order_id = p_order_id and status <> 'captured';
    update public.orders
      set status = 'payment_failed'
      where id = p_order_id and status = 'pending_payment';
    return jsonb_build_object('status', 'failed', 'orderId', p_order_id);
  end if;

  if p_outcome <> 'success' then
    raise exception 'Invalid outcome';
  end if;

  v_pay_id := 'test_pay_' || replace(gen_random_uuid()::text, '-', '');
  update public.payments
    set razorpay_payment_id = coalesce(razorpay_payment_id, v_pay_id),
        status = 'captured',
        method = coalesce(p_method, 'test_upi'),
        failure_reason = null
    where order_id = p_order_id;

  update public.orders
    set status = 'paid', paid_at = now()
    where id = p_order_id and status in ('pending_payment', 'payment_failed')
    returning id into v_won;

  if v_won is null then
    return jsonb_build_object('status', 'captured', 'orderId', p_order_id, 'already', true);
  end if;

  insert into public.print_jobs(order_id, order_item_id, shop_id, status)
  select v_order.id, oi.id, v_order.shop_id, 'queued'
  from public.order_items oi
  where oi.order_id = v_order.id
  on conflict (order_item_id) do nothing;

  update public.orders set status = 'queued' where id = v_order.id and status = 'paid';

  insert into public.notifications(user_id, order_id, title, body)
  values (v_order.customer_id, v_order.id, 'Payment received (Test)', 'Order ' || v_order.order_no || ' is queued for printing.');

  select owner_id into v_shop_owner from public.shops where id = v_order.shop_id;
  if v_shop_owner is not null then
    insert into public.notifications(user_id, order_id, title, body)
    values (v_shop_owner, v_order.id, 'New paid order', 'Order ' || v_order.order_no || ' is ready to print.');
  end if;

  return jsonb_build_object('status', 'captured', 'orderId', p_order_id, 'already', false);
end $$;
revoke all on function public.rpc_complete_test_payment(text, uuid, text, text) from public;
grant execute on function public.rpc_complete_test_payment(text, uuid, text, text) to authenticated;

-- 5. Confirm real Razorpay gateway payment (server-secret guarded)
create or replace function public.rpc_confirm_gateway_payment(
  p_server_secret text,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_method text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_shop_owner uuid;
  v_won uuid;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;

  select * into v_order from public.orders where razorpay_order_id = p_razorpay_order_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  update public.payments
    set razorpay_payment_id = coalesce(razorpay_payment_id, p_razorpay_payment_id),
        status = 'captured',
        method = coalesce(p_method, method),
        failure_reason = null
    where razorpay_order_id = p_razorpay_order_id;

  update public.orders
    set status = 'paid', paid_at = now()
    where id = v_order.id and status in ('pending_payment', 'payment_failed')
    returning id into v_won;

  if v_won is null then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  insert into public.print_jobs(order_id, order_item_id, shop_id, status)
  select v_order.id, oi.id, v_order.shop_id, 'queued'
  from public.order_items oi
  where oi.order_id = v_order.id
  on conflict (order_item_id) do nothing;

  update public.orders set status = 'queued' where id = v_order.id and status = 'paid';

  insert into public.notifications(user_id, order_id, title, body)
  values (v_order.customer_id, v_order.id, 'Payment received', 'Order ' || v_order.order_no || ' is queued for printing.');

  select owner_id into v_shop_owner from public.shops where id = v_order.shop_id;
  if v_shop_owner is not null then
    insert into public.notifications(user_id, order_id, title, body)
    values (v_shop_owner, v_order.id, 'New paid order', 'Order ' || v_order.order_no || ' is ready to print.');
  end if;

  return jsonb_build_object('ok', true, 'already', false);
end $$;
revoke all on function public.rpc_confirm_gateway_payment(text, text, text, text) from public;
grant execute on function public.rpc_confirm_gateway_payment(text, text, text, text) to anon, authenticated;

-- 6. Razorpay webhook handler (server-secret guarded + idempotent)
create or replace function public.rpc_handle_razorpay_webhook(
  p_server_secret text,
  p_event_id text,
  p_event_type text,
  p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ins text;
  v_pay jsonb;
  v_ref jsonb;
  v_order_id uuid;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;

  if p_event_id is not null and p_event_id <> '' then
    insert into public.webhook_events(event_id, event_type, payload)
    values (p_event_id, p_event_type, p_payload)
    on conflict (event_id) do nothing
    returning event_id into v_ins;
    if v_ins is null then
      return jsonb_build_object('ok', true, 'duplicate', true);
    end if;
  end if;

  v_pay := p_payload->'payload'->'payment'->'entity';
  if p_event_type in ('payment.captured', 'order.paid') and v_pay is not null then
    perform public.rpc_confirm_gateway_payment(
      p_server_secret, v_pay->>'order_id', v_pay->>'id', v_pay->>'method'
    );
  elsif p_event_type = 'payment.failed' and v_pay is not null then
    update public.payments
      set status = 'failed', failure_reason = v_pay->>'error_description'
      where razorpay_order_id = v_pay->>'order_id' and status <> 'captured';
    update public.orders
      set status = 'payment_failed'
      where razorpay_order_id = v_pay->>'order_id' and status = 'pending_payment';
  elsif p_event_type = 'refund.processed' then
    v_ref := p_payload->'payload'->'refund'->'entity';
    if v_ref is not null then
      update public.refunds set status = 'processed'
        where razorpay_refund_id = v_ref->>'id'
        returning order_id into v_order_id;
      if v_order_id is not null then
        update public.orders set status = 'refunded' where id = v_order_id;
        update public.payments set status = 'refunded' where order_id = v_order_id;
      end if;
    end if;
  elsif p_event_type = 'refund.failed' then
    v_ref := p_payload->'payload'->'refund'->'entity';
    if v_ref is not null then
      update public.refunds set status = 'failed' where razorpay_refund_id = v_ref->>'id';
    end if;
  end if;

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_handle_razorpay_webhook(text, text, text, jsonb) from public;
grant execute on function public.rpc_handle_razorpay_webhook(text, text, text, jsonb) to anon, authenticated;

-- 7. Generate one-time pairing code for Print Agent
create or replace function public.rpc_generate_pairing_code(p_shop_id uuid, p_code_hash text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.owns_shop(p_shop_id) or public.is_admin()) then
    raise exception 'Forbidden';
  end if;
  if not exists(select 1 from public.shops where id = p_shop_id and status = 'approved') then
    raise exception 'Shop must be approved first';
  end if;
  insert into public.print_agents(shop_id, pairing_code_hash, pairing_expires_at)
  values (p_shop_id, p_code_hash, now() + interval '15 minutes');
end $$;
revoke all on function public.rpc_generate_pairing_code(uuid, text) from public;
grant execute on function public.rpc_generate_pairing_code(uuid, text) to authenticated;

-- 8. Shopkeeper / Admin order actions + Print Agent Simulator
create or replace function public.rpc_shop_order_action(
  p_order_id uuid,
  p_action text,
  p_pin text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_pay public.payments%rowtype;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then return jsonb_build_object('error', 'Order not found'); end if;
  if not (public.owns_shop(v_order.shop_id) or public.is_admin()) then
    raise exception 'Forbidden';
  end if;

  if p_action = 'collected' then
    if v_order.status <> 'ready_for_collection' then
      return jsonb_build_object('error', 'Order is not ready for collection');
    end if;
    if p_pin is not null and trim(p_pin) <> '' and trim(p_pin) <> v_order.collection_pin then
      return jsonb_build_object('error', 'Invalid collection PIN');
    end if;
    update public.orders set status = 'collected', collected_at = now() where id = p_order_id;
    update public.print_jobs set status = 'completed'
      where order_id = p_order_id and status = 'printed_unconfirmed';
    insert into public.notifications(user_id, order_id, title, body)
    values (v_order.customer_id, v_order.id, 'Order collected', 'Order ' || v_order.order_no || ' has been collected. Thank you!');

  elsif p_action = 'retry' then
    if v_order.status not in ('print_failed', 'ready_for_collection') then
      return jsonb_build_object('error', 'Cannot retry in current status');
    end if;
    update public.print_jobs set status = 'queued', last_error = null
      where order_id = p_order_id and status in ('failed', 'printed_unconfirmed');
    update public.orders set status = 'queued' where id = p_order_id;

  elsif p_action = 'simulate_sent' then
    if v_order.status not in ('paid', 'queued', 'print_failed') then
      return jsonb_build_object('error', 'Cannot simulate sent in current status');
    end if;
    update public.print_jobs set status = 'sent_to_agent', sent_at = now(), attempts = attempts + 1
      where order_id = p_order_id and status in ('queued', 'failed');
    update public.orders set status = 'sent_to_agent' where id = p_order_id;

  elsif p_action = 'simulate_printing' then
    if v_order.status not in ('paid', 'queued', 'sent_to_agent', 'print_failed') then
      return jsonb_build_object('error', 'Cannot simulate printing in current status');
    end if;
    update public.print_jobs
      set status = 'printing',
          accepted_at = coalesce(accepted_at, now()),
          spooler_job_id = coalesce(spooler_job_id, 'SIM-' || substr(v_order.order_no, 4))
      where order_id = p_order_id and status in ('queued', 'sent_to_agent', 'accepted_by_spooler', 'failed');
    update public.orders set status = 'printing' where id = p_order_id;

  elsif p_action = 'simulate_ready' then
    if v_order.status not in ('paid', 'queued', 'sent_to_agent', 'printing') then
      return jsonb_build_object('error', 'Cannot mark ready in current status');
    end if;
    update public.print_jobs
      set status = 'printed_unconfirmed',
          accepted_at = coalesce(accepted_at, now()),
          finished_at = now()
      where order_id = p_order_id and status in ('queued', 'sent_to_agent', 'accepted_by_spooler', 'printing');
    update public.orders set status = 'ready_for_collection' where id = p_order_id;
    insert into public.notifications(user_id, order_id, title, body)
    values (v_order.customer_id, v_order.id, 'Your printout is ready', 'Order ' || v_order.order_no || ': collect it from the shop with PIN ' || v_order.collection_pin || '.');

  elsif p_action = 'simulate_fail' then
    if v_order.status not in ('paid', 'queued', 'sent_to_agent', 'printing') then
      return jsonb_build_object('error', 'Cannot simulate failure in current status');
    end if;
    update public.print_jobs
      set status = 'failed',
          last_error = 'Simulated printer error (paper jam / offline)',
          finished_at = now()
      where order_id = p_order_id and status in ('queued', 'sent_to_agent', 'accepted_by_spooler', 'printing');
    update public.orders set status = 'print_failed' where id = p_order_id;
    insert into public.notifications(user_id, order_id, title, body)
    values (v_order.customer_id, v_order.id, 'Printing problem', 'Order ' || v_order.order_no || ' hit a problem. The shop will retry.');

  elsif p_action = 'test_refund' then
    if v_order.status not in ('paid', 'queued', 'sent_to_agent', 'print_failed', 'ready_for_collection') then
      return jsonb_build_object('error', 'Order cannot be refunded in current status');
    end if;
    select * into v_pay from public.payments
      where order_id = p_order_id and status = 'captured'
      order by created_at desc limit 1;
    if not found or v_pay.razorpay_payment_id not like 'test_pay_%' then
      return jsonb_build_object('error', 'Not a captured test payment');
    end if;
    if exists(select 1 from public.refunds where order_id = p_order_id) then
      return jsonb_build_object('error', 'Refund already exists');
    end if;
    insert into public.refunds(order_id, payment_id, razorpay_refund_id, amount_paise, reason, status, initiated_by)
    values (
      p_order_id, v_pay.id, 'test_rfnd_' || replace(gen_random_uuid()::text, '-', ''),
      v_pay.amount_paise, 'Test refund', 'processed', v_uid
    );
    update public.payments set status = 'refunded' where id = v_pay.id;
    update public.orders set status = 'refunded' where id = p_order_id;
    update public.print_jobs set status = 'cancelled'
      where order_id = p_order_id and status in ('queued', 'sent_to_agent', 'failed', 'printed_unconfirmed');
    insert into public.notifications(user_id, order_id, title, body)
    values (v_order.customer_id, v_order.id, 'Test refund processed', 'Order ' || v_order.order_no || ' has been refunded.');
  else
    return jsonb_build_object('error', 'Unknown action');
  end if;

  insert into public.audit_logs(actor_id, action, entity, entity_id)
  values (v_uid, 'order.' || p_action, 'order', p_order_id::text);

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_shop_order_action(uuid, text, text) from public;
grant execute on function public.rpc_shop_order_action(uuid, text, text) to authenticated;

-- 9. Record live gateway refund (server-secret guarded)
create or replace function public.rpc_record_gateway_refund(
  p_server_secret text,
  p_order_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_razorpay_refund_id text,
  p_failed boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pay public.payments%rowtype;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  select * into v_pay from public.payments
    where order_id = p_order_id and status = 'captured'
    order by created_at desc limit 1;
  if not found then return jsonb_build_object('error', 'No captured payment'); end if;
  if exists(select 1 from public.refunds where order_id = p_order_id) then
    return jsonb_build_object('error', 'Refund already exists');
  end if;

  insert into public.refunds(order_id, payment_id, razorpay_refund_id, amount_paise, reason, status, initiated_by)
  values (
    p_order_id, v_pay.id, p_razorpay_refund_id, v_pay.amount_paise,
    p_reason, case when p_failed then 'failed'::public.refund_status else 'initiated'::public.refund_status end,
    p_actor_id
  );
  if not p_failed then
    update public.orders set status = 'refund_initiated' where id = p_order_id;
    update public.print_jobs set status = 'cancelled'
      where order_id = p_order_id and status in ('queued', 'failed', 'sent_to_agent');
    insert into public.audit_logs(actor_id, action, entity, entity_id)
    values (p_actor_id, 'refund.initiate', 'order', p_order_id::text);
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_record_gateway_refund(text, uuid, uuid, text, text, boolean) from public;
grant execute on function public.rpc_record_gateway_refund(text, uuid, uuid, text, text, boolean) to authenticated;

-- 10. Print Agent RPCs (token-hash authenticated)
create or replace function public.rpc_agent_pair(p_code text, p_name text, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code_hash text := encode(pg_catalog.sha256(convert_to(upper(trim(p_code)), 'UTF8')), 'hex');
  v_agent public.print_agents%rowtype;
begin
  update public.print_agents
    set token_hash = p_token_hash,
        pairing_code_hash = null,
        pairing_expires_at = null,
        name = coalesce(nullif(left(trim(p_name), 60), ''), 'Shop PC')
    where pairing_code_hash = v_code_hash
      and pairing_expires_at > now()
    returning * into v_agent;
  if not found then return null; end if;
  return jsonb_build_object('agentId', v_agent.id, 'shopId', v_agent.shop_id);
end $$;
revoke all on function public.rpc_agent_pair(text, text, text) from public;
grant execute on function public.rpc_agent_pair(text, text, text) to anon, authenticated;

create or replace function public.rpc_agent_heartbeat(p_token text, p_version text, p_printers jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_hash text := encode(pg_catalog.sha256(convert_to(p_token, 'UTF8')), 'hex');
  v_agent public.print_agents%rowtype;
  v_paused boolean;
  v_default text;
begin
  select * into v_agent from public.print_agents where token_hash = v_hash and not revoked;
  if not found then return null; end if;

  update public.print_agents
    set last_heartbeat_at = now(), agent_version = left(p_version, 20)
    where id = v_agent.id;

  if jsonb_typeof(p_printers) = 'array' and jsonb_array_length(p_printers) > 0 then
    insert into public.shop_printers(
      shop_id, agent_id, system_name, supports_color, supports_duplex,
      paper_sizes, online, last_status, last_status_at
    )
    select
      v_agent.shop_id,
      v_agent.id,
      left(x->>'name', 200),
      coalesce((x->>'color')::boolean, false),
      coalesce((x->>'duplex')::boolean, false),
      coalesce(array(select jsonb_array_elements_text(x->'paper_sizes')), array['A4']),
      coalesce((x->>'online')::boolean, false),
      left(x->>'status', 100),
      now()
    from (select value as x from jsonb_array_elements(p_printers) limit 30) s
    where coalesce(x->>'name', '') <> ''
    on conflict (shop_id, system_name) do update set
      agent_id = excluded.agent_id,
      supports_color = excluded.supports_color,
      supports_duplex = excluded.supports_duplex,
      paper_sizes = excluded.paper_sizes,
      online = excluded.online,
      last_status = excluded.last_status,
      last_status_at = excluded.last_status_at;
  end if;

  select auto_print_paused into v_paused from public.shops where id = v_agent.shop_id;
  select system_name into v_default from public.shop_printers
    where shop_id = v_agent.shop_id and is_default limit 1;

  return jsonb_build_object('paused', coalesce(v_paused, false), 'defaultPrinter', v_default);
end $$;
revoke all on function public.rpc_agent_heartbeat(text, text, jsonb) from public;
grant execute on function public.rpc_agent_heartbeat(text, text, jsonb) to anon, authenticated;

create or replace function public.rpc_agent_claim_jobs(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_hash text := encode(pg_catalog.sha256(convert_to(p_token, 'UTF8')), 'hex');
  v_agent public.print_agents%rowtype;
  v_shop public.shops%rowtype;
  v_job record;
  v_out jsonb := '[]'::jsonb;
begin
  select * into v_agent from public.print_agents where token_hash = v_hash and not revoked;
  if not found then return null; end if;

  select * into v_shop from public.shops where id = v_agent.shop_id;
  if not found or v_shop.status <> 'approved' or v_shop.auto_print_paused then
    return jsonb_build_object('jobs', '[]'::jsonb);
  end if;

  -- Recover stale sent jobs
  update public.print_jobs
    set status = 'queued'
    where shop_id = v_agent.shop_id
      and status = 'sent_to_agent'
      and sent_at < now() - interval '2 minutes';

  for v_job in
    select pj.id, pj.order_id, pj.order_item_id, pj.attempts
    from public.print_jobs pj
    where pj.shop_id = v_agent.shop_id and pj.status = 'queued'
    order by pj.created_at
    limit 3
    for update skip locked
  loop
    update public.print_jobs
      set status = 'sent_to_agent', agent_id = v_agent.id, sent_at = now(), attempts = v_job.attempts + 1
      where id = v_job.id;

    update public.orders
      set status = 'sent_to_agent'
      where id = v_job.order_id and status in ('queued', 'print_failed');

    v_out := v_out || (
      select jsonb_build_object(
        'id', v_job.id,
        'storage_path', d.storage_path,
        'sha256', d.sha256,
        'settings', jsonb_build_object(
          'color', oi.color,
          'paper_size', oi.paper_size,
          'sides', oi.sides,
          'orientation', oi.orientation,
          'copies', oi.copies,
          'page_range', oi.page_range
        )
      )
      from public.order_items oi
      join public.documents d on d.id = oi.document_id
      where oi.id = v_job.order_item_id
    );
  end loop;

  return jsonb_build_object('jobs', v_out);
end $$;
revoke all on function public.rpc_agent_claim_jobs(text) from public;
grant execute on function public.rpc_agent_claim_jobs(text) to anon, authenticated;

create or replace function public.rpc_agent_report_job(
  p_token text,
  p_job_id uuid,
  p_status text,
  p_spooler_job_id text default null,
  p_error text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_hash text := encode(pg_catalog.sha256(convert_to(p_token, 'UTF8')), 'hex');
  v_agent public.print_agents%rowtype;
  v_job public.print_jobs%rowtype;
  v_allowed boolean := false;
  v_statuses public.job_status[];
  v_next public.order_status;
  v_ord public.orders%rowtype;
begin
  select * into v_agent from public.print_agents where token_hash = v_hash and not revoked;
  if not found then return null; end if;

  if p_status not in ('accepted_by_spooler', 'printing', 'printed_unconfirmed', 'failed') then
    return jsonb_build_object('error', 'Invalid status');
  end if;

  select * into v_job from public.print_jobs where id = p_job_id;
  if not found or v_job.shop_id <> v_agent.shop_id then
    return jsonb_build_object('error', 'Not found');
  end if;
  if v_job.status::text = p_status then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  v_allowed := (v_job.status = 'sent_to_agent' and p_status in ('accepted_by_spooler', 'printing', 'printed_unconfirmed', 'failed'))
    or (v_job.status = 'accepted_by_spooler' and p_status in ('printing', 'printed_unconfirmed', 'failed'))
    or (v_job.status = 'printing' and p_status in ('printed_unconfirmed', 'failed'));
  if not v_allowed then
    return jsonb_build_object('ok', true, 'ignored', true);
  end if;

  update public.print_jobs
    set status = p_status::public.job_status,
        spooler_job_id = coalesce(p_spooler_job_id, spooler_job_id),
        last_error = case when p_status = 'failed' then coalesce(p_error, 'Unknown error') else null end,
        accepted_at = case when p_status = 'accepted_by_spooler' then now() else accepted_at end,
        finished_at = case when p_status in ('printed_unconfirmed', 'failed') then now() else finished_at end
    where id = p_job_id and status = v_job.status;

  select array_agg(status) into v_statuses from public.print_jobs where order_id = v_job.order_id;
  if 'failed'::public.job_status = any(v_statuses) then
    v_next := 'print_failed';
  elsif not exists(select 1 from unnest(v_statuses) s where s not in ('printed_unconfirmed', 'completed')) then
    v_next := 'ready_for_collection';
  elsif exists(select 1 from unnest(v_statuses) s where s in ('accepted_by_spooler', 'printing')) then
    v_next := 'printing';
  end if;

  if v_next is not null then
    update public.orders
      set status = v_next
      where id = v_job.order_id and status in ('queued', 'sent_to_agent', 'printing', 'print_failed')
      returning * into v_ord;
    if found and v_next = 'ready_for_collection' then
      insert into public.notifications(user_id, order_id, title, body)
      values (v_ord.customer_id, v_ord.id, 'Your printout is ready', 'Order ' || v_ord.order_no || ': collect it from the shop with your PIN.');
    elsif found and v_next = 'print_failed' then
      insert into public.notifications(user_id, order_id, title, body)
      values (v_ord.customer_id, v_ord.id, 'Printing problem', 'Order ' || v_ord.order_no || ' hit a problem. The shop will retry.');
    end if;
  end if;

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rpc_agent_report_job(text, uuid, text, text, text) from public;
grant execute on function public.rpc_agent_report_job(text, uuid, text, text, text) to anon, authenticated;

-- Realtime
alter publication supabase_realtime add table public.orders, public.print_jobs, public.notifications, public.print_agents;

-- Storage: private bucket; customers upload into their own folder <uid>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;

create policy "docs_upload_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "docs_read_authorized" on storage.objects for select to authenticated
  using (
    bucket_id = 'documents' and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.documents d
        join public.shops s on s.id = d.shop_id
        where d.storage_path = storage.objects.name
          and (s.owner_id = (select auth.uid()) or public.is_admin())
      )
    )
  );

create policy "docs_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
