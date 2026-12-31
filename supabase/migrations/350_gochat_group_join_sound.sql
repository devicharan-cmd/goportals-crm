-- Play the join cue for each group participant entering an occupied call.
begin;
alter table public.chat_call_participant_events rename column late_invitation to join_sound_eligible;

create or replace function public.chat_record_participant_event()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_sound boolean := false;
begin
  if new.status = 'joined' and (tg_op = 'INSERT' or old.status <> 'joined') then
    if tg_op = 'UPDATE' then
      select case when conv.kind='group' then exists (
        select 1 from public.chat_call_participants p where p.call_id=new.call_id
          and p.profile_id<>new.profile_id and p.status='joined'
      ) else c.started_at is not null and new.invited_at >= c.started_at
        and new.invited_at > c.created_at end into v_sound
      from public.chat_calls c join public.chat_conversations conv on conv.id=c.conversation_id
      where c.id=new.call_id;
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'joined' and new.status = 'left' then
    null;
  else
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.call_id::text, 348));
  insert into public.chat_call_participant_events(call_id, profile_id, action, join_sound_eligible)
    values (new.call_id, new.profile_id, new.status, coalesce(v_sound, false));
  return null;
end $$;

create or replace function public.chat_call_participant_events_since(p_call_id uuid, p_after text default '0')
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_joined timestamptz; v_after bigint;
begin
  if not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  select joined_at into v_joined from public.chat_call_participants
    where call_id=p_call_id and profile_id=auth.uid() and status='joined';
  if v_joined is null then raise exception 'Call unavailable'; end if;
  v_after := greatest(0, coalesce(p_after, '0')::bigint);
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id::text, 'profileId', e.profile_id, 'name', p.full_name,
    'action', e.action, 'playJoinSound', e.join_sound_eligible
  ) order by e.id), '[]'::jsonb) from (
    select id, profile_id, action, join_sound_eligible from public.chat_call_participant_events
    where call_id=p_call_id and id>v_after and created_at>=v_joined
    order by id limit 100
  ) e join public.profiles p on p.id=e.profile_id);
end $$;
notify pgrst, 'reload schema';
commit;
