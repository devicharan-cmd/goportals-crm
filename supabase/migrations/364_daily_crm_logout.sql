-- End CRM Auth sessions at the next midnight in Asia/Kolkata.
begin;
create schema if not exists crm_session_private;
revoke all on schema crm_session_private from public,anon,authenticated;
create table crm_session_private.daily_logout (
  singleton boolean primary key default true check(singleton),
  enabled_at timestamptz not null,
  last_cutoff timestamptz not null
);
alter table crm_session_private.daily_logout enable row level security;
insert into crm_session_private.daily_logout(singleton,enabled_at,last_cutoff)
select true,
  (date_trunc('day',now() at time zone 'Asia/Kolkata') + interval '1 day') at time zone 'Asia/Kolkata',
  date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';

-- The minute schedule also catches a missed midnight after a database outage.
-- Sessions created on or after the cutoff are always preserved.
create function crm_session_private.process_daily_logout()
returns void language plpgsql security definer set search_path='' as $$
declare
  v_cutoff timestamptz := date_trunc('day',clock_timestamp() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v_state crm_session_private.daily_logout%rowtype;
begin
  select * into v_state from crm_session_private.daily_logout where singleton for update;
  if not found or v_cutoff < v_state.enabled_at or v_cutoff <= v_state.last_cutoff then return; end if;
  delete from auth.refresh_tokens r
  where r.session_id in (select s.id from auth.sessions s where s.created_at < v_cutoff)
     or (r.session_id is null and r.created_at < v_cutoff);
  delete from auth.sessions where created_at < v_cutoff;
  update crm_session_private.daily_logout set last_cutoff=v_cutoff where singleton;
end $$;
revoke all on function crm_session_private.process_daily_logout() from public,anon,authenticated;

-- The browser and server use the same clock and original session creation time.
create function public.crm_daily_logout_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_now timestamptz := statement_timestamp();
  v_today timestamptz := date_trunc('day',statement_timestamp() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v_enabled timestamptz;
  v_active boolean;
begin
  select enabled_at into v_enabled from crm_session_private.daily_logout where singleton;
  select exists(
    select 1 from auth.sessions s
    where s.id::text = (auth.jwt()->>'session_id') and s.user_id=auth.uid()
      and (v_today < v_enabled or s.created_at >= v_today)
  ) into v_active;
  return jsonb_build_object('active',v_active,'serverNow',v_now,
    'nextLogoutAt',(date_trunc('day',v_now at time zone 'Asia/Kolkata') + interval '1 day') at time zone 'Asia/Kolkata');
end $$;
revoke all on function public.crm_daily_logout_status() from public,anon;
grant execute on function public.crm_daily_logout_status() to authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('crm-daily-logout','* * * * *','select crm_session_private.process_daily_logout()');
notify pgrst,'reload schema';
commit;
