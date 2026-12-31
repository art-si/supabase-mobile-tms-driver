begin;

create or replace function app_private.tms_driver_service_page(
  p_kind text, p_keyword text, p_before_time timestamptz, p_before_id uuid, p_waybill_id uuid, p_limit integer
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_driver uuid := app_private.current_user_driver_id();
  v_tenant uuid := case when p_kind in ('exception','exception_history')
    then app_private.current_user_tenant_id() else app_private.auth_user_tenant_id() end;
  v_actor uuid := app_private.current_app_user_id();
  size integer := least(greatest(coalesce(p_limit,20),1),100);
  needle text := lower(btrim(coalesce(p_keyword,'')));
  entries jsonb;
  cursor jsonb;
begin
  if auth.uid() is null or v_driver is null or v_tenant is null or
      (p_kind in ('exception','exception_history') and v_actor is null) then
    raise exception '仅已登录的司机可查看自己的业务记录' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('pickup','delivery','exception','exception_history') or
      ((p_before_time is null) <> (p_before_id is null)) then
    raise exception '司机业务分页条件无效' using errcode = '22023';
  end if;

  if p_kind = 'exception_history' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.time desc,r.id desc),'[]'::jsonb) into entries from (
      select e.id, e.created_at as time, e.created_at, e.exception_type, e.stage, e.occurred_at, e.status,
        e.history #>> '{0,waybill_no}' as waybill_no, e.history #> '{0,extra_freight}' as extra_freight
      from public.tms_order_exception e
      where e.tenant_id = v_tenant and e.created_by = v_actor and e.history #>> '{0,source}' = 'driver_mobile'
        and (p_before_time is null or (e.created_at,e.id) < (p_before_time,p_before_id))
      order by e.created_at desc,e.id desc limit size + 1
    ) r;
  else
    select coalesce(jsonb_agg(to_jsonb(r) order by r.time desc,r.id desc),'[]'::jsonb) into entries from (
      select w.id, w.create_time as time, w.waybill_no, coalesce(v.plate_no,'') as plate_no,
        case p_kind when 'pickup' then w.origin_city when 'delivery' then w.destination_city end as station
      from public.tms_waybill w
      join public.mdm_driver d on d.tenant_id = w.tenant_id and d.id = w.driver_id and d.enabled
      left join public.mdm_vehicle v on v.tenant_id = w.tenant_id and v.id = w.vehicle_id
      where w.tenant_id = v_tenant and w.driver_id = v_driver
        and (p_waybill_id is null or w.id = p_waybill_id)
        and (p_before_time is null or (w.create_time,w.id) < (p_before_time,p_before_id))
        and (needle = '' or strpos(lower(concat_ws(' ',w.waybill_no,v.plate_no,w.origin_city,w.destination_city)),needle)>0)
        and (
          (p_kind = 'exception' and w.status <> 'cancelled' and exists (
            select 1 from public.tms_order o where o.tenant_id = w.tenant_id and o.id = w.order_id and o.order_status <> 'cancelled'
          ))
          or (p_kind in ('pickup','delivery') and
            ((p_kind = 'pickup' and w.status = 'accepted') or (p_kind = 'delivery' and w.status = 'transporting' and w.arrived_at is null))
            and char_length(btrim(d.driver_name)) between 1 and 60 and d.phone ~ '^[+0-9() -]{6,24}$'
            and char_length(btrim(v.plate_no)) between 1 and 24 and not exists (
              select 1 from public.tms_waybill_appointment a
              where a.tenant_id = v_tenant and a.kind = p_kind and w.id = any(a.selected_waybill_ids)
            ))
        )
      order by w.create_time desc,w.id desc limit size + 1
    ) r;
  end if;

  if jsonb_array_length(entries) > size then
    entries := entries - size;
    cursor := jsonb_build_object('time',entries -> -1 -> 'time','id',entries -> -1 -> 'id');
  end if;
  return jsonb_build_object('records',entries,'next_cursor',cursor);
end;
$$;

create or replace function public.tms_list_driver_mobile_service_page(
  p_kind text, p_keyword text default '', p_before_time timestamptz default null, p_before_id uuid default null,
  p_waybill_id uuid default null, p_limit integer default 20
) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select app_private.tms_driver_service_page(p_kind,p_keyword,p_before_time,p_before_id,p_waybill_id,p_limit) $$;

revoke all on function app_private.tms_driver_service_page(text,text,timestamptz,uuid,uuid,integer) from public,anon;
revoke all on function public.tms_list_driver_mobile_service_page(text,text,timestamptz,uuid,uuid,integer) from public,anon;
grant execute on function app_private.tms_driver_service_page(text,text,timestamptz,uuid,uuid,integer) to authenticated;
grant execute on function public.tms_list_driver_mobile_service_page(text,text,timestamptz,uuid,uuid,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
