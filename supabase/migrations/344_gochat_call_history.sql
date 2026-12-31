-- GoChat voice and video call history.
begin;

alter table public.chat_calls add column media_type text not null default 'voice'
  check (media_type in ('voice', 'video'));

create or replace function public.chat_call_record_end()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_label text;
begin
  if old.status<>'ended' and new.status='ended' then
    v_label := case new.end_reason
      when 'no_answer' then 'Missed ' || new.media_type || ' call'
      when 'declined' then initcap(new.media_type) || ' call declined'
      when 'small_call_limit' then initcap(new.media_type) || ' call ended: six-person direct call limit'
      when 'disconnected' then initcap(new.media_type) || ' call disconnected'
      else initcap(new.media_type) || ' call ended' end;
    if new.started_at is not null and new.ended_at is not null then
      v_label := v_label || ' · ' || greatest(0, floor(extract(epoch from (new.ended_at-new.started_at)))::integer)::text || ' sec';
    end if;
    insert into public.chat_messages(conversation_id,sender_id,kind,body)
      values(new.conversation_id,new.caller_id,'system',v_label);
  end if;
  return null;
end $$;

create function public.chat_call_start_video(p_conversation_id uuid, p_invitees uuid[], p_transport text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  v_id := public.chat_call_start(p_conversation_id, p_invitees, p_transport);
  update public.chat_calls set media_type='video' where id=v_id;
  return v_id;
end $$;
revoke all on function public.chat_call_start_video(uuid,uuid[],text) from public, anon;
grant execute on function public.chat_call_start_video(uuid,uuid[],text) to authenticated;

create or replace function public.chat_call_snapshot()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'conversationId', c.conversation_id, 'callerId', c.caller_id,
    'kind', (select kind from public.chat_conversations where id=c.conversation_id),
    'title', (select title from public.chat_conversations where id=c.conversation_id),
    'transport', c.transport, 'mediaType', c.media_type, 'status', c.status, 'createdAt', c.created_at,
    'startedAt', c.started_at, 'endedAt', c.ended_at, 'endReason', c.end_reason,
    'participants', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.profile_id, 'name', pr.full_name, 'avatar', pr.avatar_url,
      'status', p.status, 'joinedAt', p.joined_at) order by p.invited_at, p.profile_id), '[]'::jsonb)
      from public.chat_call_participants p join public.profiles pr on pr.id=p.profile_id where p.call_id=c.id)
  ) order by c.created_at desc), '[]'::jsonb)
  from public.chat_calls c join public.chat_call_participants mine on mine.call_id=c.id and mine.profile_id=auth.uid()
  where (public.chat_can_read(c.conversation_id) or public.chat_call_can_view(c.id)) and c.created_at > now() - interval '7 days'
    and (c.status <> 'ended' or c.ended_at > now() - interval '1 day');
$$;

create function public.chat_call_history(p_filter text default 'all', p_search text default '', p_offset integer default 0)
returns jsonb language sql stable security definer set search_path=public as $$
  with history as (
    select c.id, c.conversation_id, c.caller_id, c.media_type, c.created_at,
      c.started_at, c.ended_at, c.end_reason, mine.joined_at, mine.status as my_status,
      case when c.caller_id=auth.uid() then 'outgoing' else 'incoming' end as direction,
      case when mine.status='declined' or c.end_reason='declined' then 'declined'
        when c.caller_id<>auth.uid() and mine.joined_at is null and c.end_reason='no_answer' then 'missed'
        when c.started_at is null then 'cancelled'
        when c.end_reason in ('disconnected','relay_unavailable','small_call_limit') then 'disconnected'
        else 'completed' end as outcome,
      case when chat.kind='group' and public.chat_can_read(chat.id) then chat.title
        else coalesce(peer.full_name, 'Voice call') end as name,
      peer.avatar_url as avatar, chat.kind
    from public.chat_call_participants mine
    join public.chat_calls c on c.id=mine.call_id and c.status='ended'
    join public.chat_conversations chat on chat.id=c.conversation_id
    join public.profiles viewer on viewer.id=mine.profile_id and viewer.status='active'
    left join lateral (
      select pr.full_name, pr.avatar_url from public.chat_call_participants other
      join public.profiles pr on pr.id=other.profile_id
      where other.call_id=c.id and other.profile_id<>auth.uid()
      order by (other.profile_id=c.caller_id) desc, other.invited_at, other.profile_id limit 1
    ) peer on true
    where mine.profile_id=auth.uid()
  ), filtered as (
    select * from history where
      (p_filter='all' or (p_filter in ('voice','video') and media_type=p_filter) or (p_filter='missed' and outcome='missed'))
      and (coalesce(trim(p_search),'')='' or position(lower(trim(p_search)) in lower(name))>0)
    order by created_at desc, id desc limit 51 offset greatest(coalesce(p_offset,0),0)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'conversationId', conversation_id, 'callerId', caller_id, 'mediaType', media_type,
    'name', name, 'avatar', avatar, 'kind', kind, 'direction', direction, 'outcome', outcome,
    'createdAt', created_at, 'startedAt', started_at, 'endedAt', ended_at,
    'participants', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.profile_id, 'name', pr.full_name, 'avatar', pr.avatar_url,
      'joined', p.joined_at is not null, 'creator', p.profile_id = filtered.caller_id
    ) order by (p.profile_id = filtered.caller_id) desc, p.invited_at, p.profile_id), '[]'::jsonb)
    from public.chat_call_participants p join public.profiles pr on pr.id = p.profile_id
    where p.call_id = filtered.id),
    'durationSeconds', case when started_at is not null and ended_at is not null
      then greatest(0, floor(extract(epoch from (ended_at-started_at)))::integer) else null end
  ) order by created_at desc, id desc), '[]'::jsonb) from filtered;
$$;

revoke all on function public.chat_call_history(text,text,integer) from public, anon;
grant execute on function public.chat_call_history(text,text,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
