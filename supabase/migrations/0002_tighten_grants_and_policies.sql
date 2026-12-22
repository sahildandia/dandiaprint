-- Revoke default anon/authenticated EXECUTE on trigger & restricted RPCs
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.rpc_log_audit(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.rpc_log_audit(text, text, text, jsonb) to authenticated;

revoke all on function public.rpc_create_order(text, uuid, int, int, int, int, int, text, jsonb) from public, anon, authenticated;
grant execute on function public.rpc_create_order(text, uuid, int, int, int, int, int, text, jsonb) to authenticated;

revoke all on function public.rpc_complete_test_payment(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.rpc_complete_test_payment(text, uuid, text, text) to authenticated;

revoke all on function public.rpc_generate_pairing_code(uuid, text) from public, anon, authenticated;
grant execute on function public.rpc_generate_pairing_code(uuid, text) to authenticated;

revoke all on function public.rpc_shop_order_action(uuid, text, text) from public, anon, authenticated;
grant execute on function public.rpc_shop_order_action(uuid, text, text) to authenticated;

revoke all on function public.rpc_record_gateway_refund(text, uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.rpc_record_gateway_refund(text, uuid, uuid, text, text, boolean) to authenticated;

revoke all on function public.verify_server_secret(text) from public, anon, authenticated;

-- Eliminate multiple permissive SELECT policies
drop policy if exists pricing_write on public.shop_pricing;
create policy pricing_insert on public.shop_pricing for insert
  with check (public.owns_shop(shop_id) or public.is_admin());
create policy pricing_update on public.shop_pricing for update
  using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());
create policy pricing_delete on public.shop_pricing for delete
  using (public.owns_shop(shop_id) or public.is_admin());

drop policy if exists agents_write on public.print_agents;
create policy agents_insert on public.print_agents for insert
  with check (public.owns_shop(shop_id) or public.is_admin());
create policy agents_update on public.print_agents for update
  using (public.owns_shop(shop_id) or public.is_admin())
  with check (public.owns_shop(shop_id) or public.is_admin());
create policy agents_delete on public.print_agents for delete
  using (public.owns_shop(shop_id) or public.is_admin());

drop policy if exists settings_admin on public.platform_settings;
create policy settings_insert on public.platform_settings for insert
  with check (public.is_admin());
create policy settings_update on public.platform_settings for update
  using (public.is_admin()) with check (public.is_admin());
create policy settings_delete on public.platform_settings for delete
  using (public.is_admin());
