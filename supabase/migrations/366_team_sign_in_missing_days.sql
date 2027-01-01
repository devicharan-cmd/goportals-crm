-- Add days without a sign-in from the start of complete history tracking.
begin;
create table crm_session_private.sign_in_tracking_start (
  singleton boolean primary key default true check(singleton),
  started_at timestamptz not null
);
alter table crm_session_private.sign_in_tracking_start enable row level security;
revoke all on crm_session_private.sign_in_tracking_start from public, anon, authenticated;
insert into crm_session_private.sign_in_tracking_start values (true, now());

create function public.team_sign_in_activity(
  p_user_id uuid, p_period text, p_before timestamptz default null, p_before_id uuid default null
)
returns table(id uuid, signed_in_at timestamptz, activity_date date, sort_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_start date;
  v_tracking date;
  v_created date;
begin
  -- Reuse the existing Team role and reporting-hierarchy authorization.
  perform 1 from public.team_sign_in_history(p_user_id, p_period, null, null);
  v_start := case p_period
    when 'week' then date_trunc('week', now() at time zone 'Asia/Kolkata')::date
    when 'month' then date_trunc('month', now() at time zone 'Asia/Kolkata')::date
    else null end;
  select (started_at at time zone 'Asia/Kolkata')::date into v_tracking
    from crm_session_private.sign_in_tracking_start where singleton;
  select (u.created_at at time zone 'Asia/Kolkata')::date into v_created
    from auth.users u where u.id = p_user_id;
  return query
  with days as (
    select d::date as day
    from generate_series(
      greatest(v_tracking, coalesce(v_created, v_tracking), coalesce(v_start, v_tracking))::timestamp,
      v_today::timestamp, interval '1 day'
    ) d
  ), activity as (
    select h.id, h.signed_in_at, (h.signed_in_at at time zone 'Asia/Kolkata')::date as day,
      h.signed_in_at as sort_time
    from crm_session_private.sign_in_history h
    where h.user_id = p_user_id
      and (v_start is null or h.signed_in_at >= v_start::timestamp at time zone 'Asia/Kolkata')
    union all
    select md5(p_user_id::text || ':' || d.day::text)::uuid, null::timestamptz, d.day,
      d.day::timestamp at time zone 'Asia/Kolkata'
    from days d
    where not exists (
      select 1 from crm_session_private.sign_in_history h
      where h.user_id = p_user_id
        and h.signed_in_at >= d.day::timestamp at time zone 'Asia/Kolkata'
        and h.signed_in_at < (d.day + 1)::timestamp at time zone 'Asia/Kolkata'
    )
  )
  select a.id, a.signed_in_at, a.day, a.sort_time from activity a
  where p_before is null or (a.sort_time, a.id) < (p_before, p_before_id)
  order by a.sort_time desc, a.id desc limit 8;
end $$;
revoke all on function public.team_sign_in_activity(uuid,text,timestamptz,uuid) from public, anon;
grant execute on function public.team_sign_in_activity(uuid,text,timestamptz,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
