begin;

create or replace function app_private.tms_driver_waybill_page(
  p_group text, p_keyword text, p_expense_only boolean, p_before_time timestamptz, p_before_id uuid, p_limit integer
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_driver uuid := app_private.current_user_driver_id();
  v_tenant uuid := app_private.current_user_tenant_id();
  read_tenant_id uuid;
  needle text := lower(btrim(coalesce(p_keyword, '')));
  size integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  result jsonb;
begin
  if auth.uid() is null or v_driver is null or v_tenant is null then
    raise sqlstate 'PGRST' using message = '{"code":"DRIVER_NOT_BOUND","message":"当前账号未绑定启用的司机档案"}',
      detail = '{"status":403,"headers":{}}';
  end if;
  if p_group is null or p_group not in ('all', 'pending', 'active', 'completed') or
      ((p_before_time is null) <> (p_before_id is null)) then
    raise exception '运单分页条件无效' using errcode = '22023';
  end if;
  read_tenant_id := app_private.current_read_tenant_id();

  with candidates as not materialized (
    select w.id, w.tenant_id, w.waybill_no, w.status, w.create_time, w.origin_city, w.destination_city,
      w.shipper_address, w.receiver_address, w.cargo_name, w.cargo_type, w.cargo_weight_ton,
      w.planned_load_time, w.planned_unload_time, w.completed_at, w.estimated_duration_min, w.remaining_distance_km,
      o.order_no, o.origin_station as from_station_name, o.destination_station as to_station_name
    from public.tms_waybill w
    left join public.tms_order o on o.tenant_id = w.tenant_id and o.id = w.order_id
    where w.driver_id = v_driver and w.tenant_id = v_tenant
      and (read_tenant_id is null or w.tenant_id = read_tenant_id)
      and (p_group = 'all' or (p_group in ('pending','completed') and w.status = p_group)
        or (p_group = 'active' and w.status in ('accepted','loading','transporting','unloading','signed')))
      and (not coalesce(p_expense_only,false) or w.status in ('accepted','loading','transporting','unloading','signed','completed'))
      and (needle = '' or strpos(lower(concat_ws(' ', w.waybill_no, w.cargo_name, w.origin_city, w.destination_city,
        w.shipper_address, w.receiver_address, o.order_no, o.origin_station, o.destination_station)), needle) > 0)
  ), window_rows as (
    select c.* from candidates c
    where p_before_time is null or (c.create_time,c.id) < (p_before_time,p_before_id)
    order by c.create_time desc,c.id desc limit size + 1
  ), page as (
    select * from window_rows order by create_time desc,id desc limit size
  )
  select jsonb_build_object(
    'records', coalesce((select jsonb_agg(to_jsonb(p) order by p.create_time desc,p.id desc) from page p), '[]'::jsonb),
    'total', case when p_before_id is null then (select count(*) from candidates) end,
    'next_cursor', case when (select count(*) from window_rows) > size then
      (select jsonb_build_object('time',p.create_time,'id',p.id) from page p order by p.create_time,p.id limit 1) end
  ) into result;
  return result;
end;
$$;

create or replace function public.tms_list_driver_mobile_waybills_page(
  p_group text default 'all', p_keyword text default '', p_expense_only boolean default false,
  p_before_time timestamptz default null, p_before_id uuid default null, p_limit integer default 20
) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select app_private.tms_driver_waybill_page(p_group,p_keyword,p_expense_only,p_before_time,p_before_id,p_limit) $$;

revoke all on function app_private.tms_driver_waybill_page(text,text,boolean,timestamptz,uuid,integer) from public, anon;
revoke all on function public.tms_list_driver_mobile_waybills_page(text,text,boolean,timestamptz,uuid,integer) from public, anon;
grant execute on function app_private.tms_driver_waybill_page(text,text,boolean,timestamptz,uuid,integer) to authenticated;
grant execute on function public.tms_list_driver_mobile_waybills_page(text,text,boolean,timestamptz,uuid,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
