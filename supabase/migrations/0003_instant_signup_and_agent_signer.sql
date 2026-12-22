-- Instant signup RPC (bypasses hosted Supabase default 2/hr SMTP email rate limit)
-- + internal storage signer helper so /api/agent/jobs can mint signed PDF URLs without service_role.

create or replace function public.rpc_register_user(
  p_server_secret text,
  p_email text,
  p_password text,
  p_full_name text,
  p_role text default 'customer'
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := left(trim(coalesce(p_full_name, '')), 100);
  v_role text := case when p_role = 'shopkeeper' then 'shopkeeper' else 'customer' end;
  v_uid uuid;
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('error', 'Please enter a valid email address.');
  end if;
  if p_password is null or length(p_password) < 8 or length(p_password) > 128 then
    return jsonb_build_object('error', 'Password must be at least 8 characters.');
  end if;
  if v_name = '' then
    return jsonb_build_object('error', 'Please enter your full name.');
  end if;
  if exists(select 1 from auth.users where lower(email) = v_email) then
    return jsonb_build_object('error', 'An account with this email already exists. Please log in.');
  end if;

  v_uid := gen_random_uuid();
  insert into auth.users(
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token,
    email_change_token_new, email_change, email_change_token_current,
    reauthentication_token, phone_change, phone_change_token,
    raw_app_meta_data, raw_user_meta_data,
    is_super_admin, created_at, updated_at, is_sso_user, is_anonymous
  ) values (
    '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
    v_email, extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(), '', '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', v_name, 'role', v_role),
    false, now(), now(), false, false
  );

  insert into auth.identities(
    id, provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at
  ) values (
    gen_random_uuid(), v_uid::text, v_uid,
    jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email', now(), now(), now()
  );

  return jsonb_build_object('ok', true, 'userId', v_uid);
end $$;
revoke all on function public.rpc_register_user(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.rpc_register_user(text, text, text, text, text) to anon, authenticated;

-- Internal storage signer check (lets the server sign agent PDF download URLs without service_role)
create or replace function public.is_storage_signer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from auth.users
    where id = (select auth.uid()) and email = 'storage-signer@sahilprint.local'
  )
$$;
revoke all on function public.is_storage_signer() from public, anon, authenticated;
grant execute on function public.is_storage_signer() to authenticated;

drop policy if exists "docs_read_authorized" on storage.objects;
create policy "docs_read_authorized" on storage.objects for select to authenticated
  using (
    bucket_id = 'documents' and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_storage_signer()
      or exists (
        select 1 from public.documents d
        join public.shops s on s.id = d.shop_id
        where d.storage_path = storage.objects.name
          and (s.owner_id = (select auth.uid()) or public.is_admin())
      )
    )
  );
