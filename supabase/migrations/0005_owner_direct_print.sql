-- Owner direct print RPC: lets an approved shopkeeper send documents straight to their own
-- shop's printer at ₹0 cost without going through payment checkout.

create or replace function public.rpc_owner_direct_print(
  p_server_secret text,
  p_shop_id uuid,
  p_items jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_item jsonb;
  v_doc_id uuid;
  v_order_item_id uuid;
  v_gateway_id text := 'owner_print_' || replace(gen_random_uuid()::text, '-', '');
begin
  if not public.verify_server_secret(p_server_secret) then
    raise exception 'Forbidden';
  end if;
  if v_uid is null or exists(select 1 from public.profiles where id = v_uid and suspended) then
    raise exception 'Unauthorized';
  end if;
  if not exists(
    select 1 from public.shops
    where id = p_shop_id and owner_id = v_uid and status = 'approved'
  ) then
    raise exception 'Only the approved shop owner can direct print';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one document is required';
  end if;

  insert into public.orders(
    customer_id, shop_id, status,
    subtotal_paise, platform_fee_paise, total_paise,
    commission_paise, shop_earning_paise,
    razorpay_order_id, paid_at
  ) values (
    v_uid, p_shop_id, 'queued',
    0, 0, 0,
    0, 0,
    v_gateway_id, now()
  ) returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_doc_id := (v_item->>'document_id')::uuid;
    if not exists(
      select 1 from public.documents
      where id = v_doc_id and owner_id = v_uid and shop_id = p_shop_id and deleted_at is null
    ) then
      raise exception 'Invalid document';
    end if;

    insert into public.order_items(
      order_id, document_id, color, paper_size, sides, orientation,
      copies, page_range, pages_printed, price_per_page_paise, line_total_paise
    ) values (
      v_order.id,
      v_doc_id,
      (v_item->>'color')::public.color_mode,
      v_item->>'paper_size',
      (v_item->>'sides')::public.sides_mode,
      coalesce(v_item->>'orientation', 'portrait')::public.orientation_mode,
      (v_item->>'copies')::int,
      nullif(v_item->>'page_range', ''),
      (v_item->>'pages_printed')::int,
      0,
      0
    ) returning id into v_order_item_id;

    insert into public.print_jobs(order_id, order_item_id, shop_id, status)
    values (v_order.id, v_order_item_id, p_shop_id, 'queued');
  end loop;

  insert into public.audit_logs(actor_id, action, entity, entity_id, meta)
  values (v_uid, 'shop.direct_print', 'order', v_order.id::text, jsonb_build_object('order_no', v_order.order_no));

  return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no);
end $$;

revoke all on function public.rpc_owner_direct_print(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.rpc_owner_direct_print(text, uuid, jsonb) to authenticated;
