-- Record committed call membership changes for in-call notices.
begin;

create table public.chat_call_participant_events (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.chat_calls(id) on delete cascade,
  profile_id uuid not null references public.profiles(id),
  action text not null check (action in ('joined', 'left')),
  created_at timestamptz not null default clock_timestamp()
);
create index chat_call_participant_events_cursor on public.chat_call_participant_events(call_id, id);
alter table public.chat_call_participant_events enable row level security;
revoke all on public.chat_call_participant_events from public, anon, authenticated;

create function public.chat_record_participant_event()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status = 'joined' and (tg_op = 'INSERT' or old.status <> 'joined') then
    null;
  elsif tg_op = 'UPDATE' and old.status = 'joined' and new.status = 'left' then
    null;
  else
    return null;
  end if;
  -- Serialize event IDs per call through commit so cursor readers cannot skip a late commit.
  perform pg_advisory_xact_lock(hashtextextended(new.call_id::text, 348));
  insert into public.chat_call_participant_events(call_id, profile_id, action)
    values (new.call_id, new.profile_id, new.status);
  return null;
end $$;
create trigger chat_record_participant_event after insert or update of status
  on public.chat_call_participants for each row execute function public.chat_record_participant_event();

create function public.chat_call_participant_events_since(p_call_id uuid, p_after text default '0')
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_joined timestamptz; v_after bigint;
begin
  if not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  select joined_at into v_joined from public.chat_call_participants
    where call_id=p_call_id and profile_id=auth.uid() and status='joined';
  if v_joined is null then raise exception 'Call unavailable'; end if;
  v_after := greatest(0, coalesce(p_after, '0')::bigint);
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id::text, 'profileId', e.profile_id, 'name', p.full_name, 'action', e.action
  ) order by e.id), '[]'::jsonb) from (
    select id, profile_id, action from public.chat_call_participant_events
    where call_id=p_call_id and id>v_after and created_at>=v_joined
    order by id limit 100
  ) e join public.profiles p on p.id=e.profile_id);
end $$;

revoke all on function public.chat_record_participant_event() from public, anon, authenticated;
revoke all on function public.chat_call_participant_events_since(uuid,text) from public, anon;
grant execute on function public.chat_call_participant_events_since(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;
