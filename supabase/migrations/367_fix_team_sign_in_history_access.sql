-- Qualify the reporting hierarchy ID in the history authorization check.
begin;
create or replace function public.team_sign_in_history(
  p_user_id uuid, p_period text, p_before timestamptz default null, p_before_id uuid default null
)
returns table(id uuid, signed_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_start timestamptz;
begin
  select p.role::text into v_role from public.profiles p
  where p.id = v_actor and p.status = 'active';
  if v_role is null or v_role not in ('super_admin','manager','team_lead') then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if not exists(select 1 from public.profiles p where p.id = p_user_id and p.role::text <> 'client') then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if v_role <> 'super_admin' and p_user_id <> v_actor and not exists (
    with recursive reports(id) as (
      select p.id from public.profiles p where p.reporting_to = v_actor
      union
      select p.id from public.profiles p join reports r on p.reporting_to = r.id
    ) select 1 from reports r where r.id = p_user_id
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if p_period not in ('week','month','all') or p_period is null then
    raise exception 'Invalid period' using errcode = '22023';
  end if;
  v_start := case p_period
    when 'week' then date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
    when 'month' then date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
    else null end;
  return query
    select h.id, h.signed_in_at from crm_session_private.sign_in_history h
    where h.user_id = p_user_id
      and (v_start is null or h.signed_in_at >= v_start)
      and (p_before is null or (h.signed_in_at, h.id) < (p_before, p_before_id))
    order by h.signed_in_at desc, h.id desc limit 8;
end $$;

notify pgrst, 'reload schema';
commit;

