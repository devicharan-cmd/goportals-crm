-- Record each new Auth session, including sessions later removed by logout.
begin;

create schema if not exists crm_session_private;
create table crm_session_private.sign_in_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid unique,
  signed_in_at timestamptz not null
);
alter table crm_session_private.sign_in_history enable row level security;
revoke all on crm_session_private.sign_in_history from public, anon, authenticated;
create index sign_in_history_user_time_idx
  on crm_session_private.sign_in_history(user_id, signed_in_at desc, id desc);

-- The previous latest sign-in is the only historical timestamp available.
insert into crm_session_private.sign_in_history(user_id, signed_in_at)
select id, last_sign_in_at from auth.users where last_sign_in_at is not null;

create function crm_session_private.record_sign_in()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into crm_session_private.sign_in_history(user_id, session_id, signed_in_at)
  values (new.user_id, new.id, coalesce(new.created_at, clock_timestamp()))
  on conflict (session_id) do nothing;
  return new;
end $$;
revoke all on function crm_session_private.record_sign_in() from public, anon, authenticated;
create trigger crm_record_sign_in after insert on auth.sessions
for each row execute function crm_session_private.record_sign_in();

-- Match the Team detail page's role and reporting hierarchy restrictions.
create function public.team_sign_in_history(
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
    ) select 1 from reports where id = p_user_id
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
revoke all on function public.team_sign_in_history(uuid,text,timestamptz,uuid) from public, anon;
grant execute on function public.team_sign_in_history(uuid,text,timestamptz,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
