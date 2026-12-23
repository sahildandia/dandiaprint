-- Require a one-time ₹149 (14900 paise) registration payment before a shopkeeper can register a shop.

create table if not exists public.shop_registration_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  amount_paise integer not null default 14900 check (amount_paise >= 14900),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status public.payment_status not null default 'created',
  method text,
  shop_id uuid references public.shops(id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists shop_reg_payments_owner_idx
  on public.shop_registration_payments(owner_id, status);

alter table public.shop_registration_payments enable row level security;

drop policy if exists shop_reg_payments_read on public.shop_registration_payments;
create policy shop_reg_payments_read on public.shop_registration_payments for select
  to authenticated
  using (owner_id = (select auth.uid()) or public.is_admin());

-- Tighten shops insert policy so shopkeepers cannot bypass the ₹149 registration fee
drop policy if exists shops_owner_insert on public.shops;
create policy shops_owner_insert on public.shops for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and status = 'pending'
    and exists(
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'shopkeeper' and not suspended
    )
    and exists(
      select 1 from public.shop_registration_payments p
      where p.owner_id = (select auth.uid())
        and p.status = 'captured'
        and p.amount_paise >= 14900
        and p.shop_id is null
    )
  );

-- 1. Record a pending ₹149 registration Razorpay order
create or replace function public.rpc_create_shop_reg_payment(
  p_server_secret text,
  p_razorpay_order_id text,
  p_amount_paise integer default 14900
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.shop_registration_payments%rowtype;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  if v_uid is null or not exists(
    select 1 from public.profiles where id = v_uid and role = 'shopkeeper' and not suspended
  ) then
    raise exception 'Only active shopkeepers can register a shop';
  end if;
  if exists(select 1 from public.shops where owner_id = v_uid) then
    raise exception 'You already have a registered shop';
  end if;
  if p_amount_paise < 14900 then
    raise exception 'Minimum registration fee is ₹149';
  end if;

  insert into public.shop_registration_payments(owner_id, amount_paise, razorpay_order_id, status)
  values (v_uid, p_amount_paise, p_razorpay_order_id, 'created')
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'razorpay_order_id', v_row.razorpay_order_id);
end $$;

revoke all on function public.rpc_create_shop_reg_payment(text, text, integer) from public, anon, authenticated;
grant execute on function public.rpc_create_shop_reg_payment(text, text, integer) to authenticated;

-- 2. Confirm a captured ₹149 registration payment
create or replace function public.rpc_confirm_shop_reg_payment(
  p_server_secret text,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_method text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.shop_registration_payments%rowtype;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  if v_uid is null then
    raise exception 'Unauthorized';
  end if;

  update public.shop_registration_payments
    set status = 'captured',
        razorpay_payment_id = coalesce(razorpay_payment_id, p_razorpay_payment_id),
        method = coalesce(p_method, method),
        paid_at = coalesce(paid_at, now())
  where razorpay_order_id = p_razorpay_order_id
    and owner_id = v_uid
  returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Registration payment not found');
  end if;

  insert into public.audit_logs(actor_id, action, entity, entity_id, meta)
  values (v_uid, 'shop_registration.paid', 'shop_registration_payment', v_row.id::text, jsonb_build_object('amount_paise', v_row.amount_paise));

  return jsonb_build_object('ok', true, 'id', v_row.id);
end $$;

revoke all on function public.rpc_confirm_shop_reg_payment(text, text, text, text) from public, anon, authenticated;
grant execute on function public.rpc_confirm_shop_reg_payment(text, text, text, text) to authenticated;

-- 3. Create shop atomically and link it to the captured ₹149 registration payment
create or replace function public.rpc_create_paid_shop(
  p_name text,
  p_slug text,
  p_address text,
  p_city text,
  p_pincode text,
  p_phone text,
  p_description text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_pay_id uuid;
  v_shop public.shops%rowtype;
begin
  if v_uid is null or not exists(
    select 1 from public.profiles where id = v_uid and role = 'shopkeeper' and not suspended
  ) then
    return jsonb_build_object('error', 'Unauthorized');
  end if;
  if exists(select 1 from public.shops where owner_id = v_uid) then
    return jsonb_build_object('error', 'You already have a registered shop');
  end if;

  select id into v_pay_id
  from public.shop_registration_payments
  where owner_id = v_uid
    and status = 'captured'
    and amount_paise >= 14900
    and shop_id is null
  order by paid_at desc nulls last
  limit 1
  for update;

  if v_pay_id is null then
    return jsonb_build_object('error', 'Please pay the ₹149 shop registration fee first.');
  end if;

  begin
    insert into public.shops(owner_id, name, slug, address, city, pincode, phone, description, status)
    values (
      v_uid,
      trim(p_name),
      lower(trim(p_slug)),
      trim(p_address),
      trim(p_city),
      coalesce(trim(p_pincode), ''),
      trim(p_phone),
      coalesce(trim(p_description), ''),
      'pending'
    ) returning * into v_shop;
  exception
    when unique_violation then
      return jsonb_build_object('error', 'That shop URL is already taken. Please pick another.');
    when check_violation then
      return jsonb_build_object('error', 'Shop URL must use only lowercase letters, numbers, and hyphens.');
  end;

  update public.shop_registration_payments
    set shop_id = v_shop.id
  where id = v_pay_id;

  insert into public.audit_logs(actor_id, action, entity, entity_id, meta)
  values (v_uid, 'shop.create', 'shop', v_shop.slug, jsonb_build_object('payment_id', v_pay_id));

  return jsonb_build_object('ok', true, 'shopId', v_shop.id, 'slug', v_shop.slug);
end $$;

revoke all on function public.rpc_create_paid_shop(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.rpc_create_paid_shop(text, text, text, text, text, text, text) to authenticated;
