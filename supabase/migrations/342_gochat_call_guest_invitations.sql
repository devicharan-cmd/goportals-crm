-- Invite eligible contacts to an audio call without exposing its chat history.
begin;

create function public.chat_call_eligible(p_call_id uuid, p_profile_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.chat_calls call
    join public.chat_conversations c on c.id=call.conversation_id
    join public.profiles p on p.id=p_profile_id and p.status='active'
    where call.id=p_call_id and
      ((c.audience='staff' and p.role<>'client')
       or (c.audience='client' and public.chat_can_message_client(c.client_id,p.id)))
  );
$$;

create function public.chat_call_can_view(p_call_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.chat_call_participants p
    where p.call_id=p_call_id and p.profile_id=auth.uid()
      and p.status in ('invited','joined') and public.chat_call_eligible(p_call_id,p.profile_id));
$$;

create function public.chat_call_directory(p_call_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_call_access(p_call_id) then
    (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'avatar',p.avatar_url)
      order by p.full_name),'[]'::jsonb)
     from public.profiles p where p.id<>auth.uid() and public.chat_call_eligible(p_call_id,p.id))
    else '[]'::jsonb end;
$$;

create or replace function public.chat_call_invite(p_call_id uuid, p_profile_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_limit integer;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or v_call.status='ended' or not public.chat_call_access(p_call_id) then
    raise exception 'Call unavailable';
  end if;
  if p_profile_id=auth.uid() or not public.chat_call_eligible(p_call_id,p_profile_id) then
    raise exception 'Recipient unavailable';
  end if;
  if exists(select 1 from public.chat_call_participants where call_id=p_call_id
    and profile_id=p_profile_id and status in ('joined','invited')) then
    raise exception 'Already added to the call';
  end if;
  v_limit:=case when v_call.transport='mesh' then 6 else 32 end;
  if (select count(*) from public.chat_call_participants where call_id=p_call_id and status in ('invited','joined'))>=v_limit then
    raise exception 'Call capacity exceeded';
  end if;
  insert into public.chat_call_participants(call_id,profile_id,status) values(p_call_id,p_profile_id,'invited')
    on conflict(call_id,profile_id) do update set status='invited', invited_at=now(), left_at=null;
end $$;

-- Call events go to call participants, including guests who cannot read the chat.
create function public.chat_call_notify_participants()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_chat uuid;
begin
  if tg_table_name='chat_calls' then v_id:=new.id; else v_id:=new.call_id; end if;
  select conversation_id into v_chat from public.chat_calls where id=v_id;
  insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id)
    select p.profile_id,v_chat,'call',auth.uid() from public.chat_call_participants p
    where p.call_id=v_id
    on conflict(profile_id) do update set conversation_id=excluded.conversation_id,
      event_kind='call',actor_id=excluded.actor_id,is_typing=null,message_id=null,
      version=chat_events.version+1,updated_at=now();
  return null;
end $$;
create trigger chat_call_participant_notify after insert or update of status on public.chat_call_participants
  for each row execute function public.chat_call_notify_participants();
create trigger chat_call_status_notify after update of status,transport on public.chat_calls
  for each row execute function public.chat_call_notify_participants();

revoke all on function public.chat_call_eligible(uuid,uuid), public.chat_call_can_view(uuid),
  public.chat_call_notify_participants() from public,anon,authenticated;
revoke all on function public.chat_call_directory(uuid) from public,anon;
grant execute on function public.chat_call_directory(uuid) to authenticated;
notify pgrst,'reload schema';
-- Function replacements follow.

create or replace function public.chat_call_snapshot()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'conversationId', c.conversation_id, 'kind', (select kind from public.chat_conversations where id=c.conversation_id), 'title', (select title from public.chat_conversations where id=c.conversation_id), 'callerId', c.caller_id,
    'transport', c.transport, 'status', c.status, 'createdAt', c.created_at,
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

create or replace function public.chat_call_access(p_call_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.chat_calls c join public.chat_call_participants p on p.call_id=c.id
    where c.id=p_call_id and c.status in ('ringing','active') and p.profile_id=auth.uid()
      and p.status='joined' and public.chat_call_can_view(c.id));
$$;

create or replace function public.chat_call_signal(p_call_id uuid, p_recipient_id uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat uuid;
begin
  select conversation_id into v_chat from public.chat_calls where id=p_call_id and status<>'ended' and transport='mesh';
  if v_chat is null or not public.chat_call_access(p_call_id) or not public.chat_call_can_view(p_call_id)
    or not exists(select 1 from public.chat_call_participants where call_id=p_call_id and profile_id=p_recipient_id and status='joined')
    or octet_length(coalesce(p_payload::text,''))>16000 then raise exception 'Signal unavailable'; end if;
  insert into public.chat_call_signals(call_id,sender_id,recipient_id,payload)
    values(p_call_id,auth.uid(),p_recipient_id,p_payload);
end $$;

create or replace function public.chat_call_heartbeat(p_call_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_call_participants p set heartbeat_at=now()
    from public.chat_calls c where c.id=p.call_id and c.id=p_call_id and c.status<>'ended'
      and p.profile_id=auth.uid() and p.status='joined' and public.chat_call_can_view(c.id);
end $$;

create or replace function public.chat_call_act(p_call_id uuid, p_action text)
returns void language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_status text; v_kind text;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or not public.chat_call_can_view(p_call_id) then raise exception 'Call unavailable'; end if;
  select status into v_status from public.chat_call_participants where call_id=p_call_id and profile_id=auth.uid();
  select kind into v_kind from public.chat_conversations where id=v_call.conversation_id;
  if v_status is null then raise exception 'Not invited'; end if;
  if p_action='join' and v_status='invited' and v_call.status<>'ended' and (v_call.status='active' and exists(select 1 from public.chat_call_participants where call_id=p_call_id and profile_id=auth.uid() and invited_at>now()-interval '45 seconds') or v_call.status='ringing' and v_call.expires_at>now()) then
    if exists(select 1 from public.chat_call_participants p join public.chat_calls c on c.id=p.call_id
      where p.profile_id=auth.uid() and p.status='joined' and c.status<>'ended' and c.id<>p_call_id) then
      raise exception 'Finish your current call first';
    end if;
    update public.chat_call_participants set status='joined', joined_at=now(), heartbeat_at=now() where call_id=p_call_id and profile_id=auth.uid();
    update public.chat_calls set status='active', started_at=coalesce(started_at,now()) where id=p_call_id;
  elsif p_action in ('decline','leave') and v_status in ('invited','joined') then
    update public.chat_call_participants set status=case when p_action='decline' then 'declined' else 'left' end,
      left_at=now() where call_id=p_call_id and profile_id=auth.uid();
    if not exists(select 1 from public.chat_call_participants where call_id=p_call_id and status='joined')
      or (v_kind='direct' and not exists(select 1 from public.chat_call_participants where call_id=p_call_id and status='invited')
        and (select count(*) from public.chat_call_participants where call_id=p_call_id and status='joined')<2) then
      update public.chat_calls set status='ended', ended_at=now(), end_reason=case when p_action='decline' then 'declined' else 'completed' end where id=p_call_id;
    end if;
  elsif p_action='end' and v_call.caller_id=auth.uid() and v_call.status<>'ended' then
    update public.chat_calls set status='ended', ended_at=now(), end_reason='completed' where id=p_call_id;
    update public.chat_call_participants set status='left', left_at=now() where call_id=p_call_id and status in ('invited','joined');
  else raise exception 'Call action unavailable'; end if;
  perform public.chat_signal(v_call.conversation_id,'call',auth.uid());
end $$;

create or replace function public.chat_call_react(p_call_id uuid, p_emoji text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_emoji not in ('👍','❤️','😂','😮','😢','🙏') or p_emoji is null then
    raise exception 'Reaction unavailable';
  end if;
  if not exists(select 1 from public.chat_calls c join public.chat_call_participants p on p.call_id=c.id
    where c.id=p_call_id and c.status='active' and p.profile_id=auth.uid() and p.status='joined'
      and public.chat_call_can_view(c.id)) then
    raise exception 'Call unavailable';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_call_id::text || auth.uid()::text,0));
  if exists(select 1 from public.chat_call_signals where call_id=p_call_id and sender_id=auth.uid()
    and payload->>'type'='reaction' and created_at>now()-interval '1 second') then
    raise exception 'Please wait before reacting again';
  end if;
  insert into public.chat_call_signals(call_id,sender_id,recipient_id,payload)
    select p_call_id,auth.uid(),profile_id,jsonb_build_object('type','reaction','emoji',p_emoji)
    from public.chat_call_participants where call_id=p_call_id and status='joined' and profile_id<>auth.uid();
end $$;
commit;
