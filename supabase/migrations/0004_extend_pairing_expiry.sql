-- Extend one-time Print Agent pairing code expiry to 60 minutes for 1-click installer downloads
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
  values (p_shop_id, p_code_hash, now() + interval '60 minutes');
end $$;
revoke all on function public.rpc_generate_pairing_code(uuid, text) from public, anon, authenticated;
grant execute on function public.rpc_generate_pairing_code(uuid, text) to authenticated;
