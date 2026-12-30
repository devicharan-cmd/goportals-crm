-- GoChat audio calls. Apply manually after migration 337.
begin;

create table public.chat_calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  caller_id uuid not null references public.profiles(id),
  transport text not null check (transport in ('mesh', 'room')),
  status text not null default 'ringing' check (status in ('ringing', 'active', 'ended')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  end_reason text,
  expires_at timestamptz not null default (now() + interval '45 seconds')
);
create unique index chat_calls_one_live_per_conversation on public.chat_calls(conversation_id)
  where status <> 'ended';
create index chat_calls_recent on public.chat_calls(conversation_id, created_at desc);

create table public.chat_call_participants (
  call_id uuid not null references public.chat_calls(id) on delete cascade,
  profile_id uuid not null references public.profiles(id),
  status text not null check (status in ('invited', 'joined', 'declined', 'left')),
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  left_at timestamptz,
  heartbeat_at timestamptz,
  primary key (call_id, profile_id)
);
create index chat_call_participants_profile on public.chat_call_participants(profile_id, status);

create table public.chat_call_signals (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.chat_calls(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  recipient_id uuid not null references public.profiles(id),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  check (octet_length(payload::text) <= 16000)
);
create index chat_call_signals_recipient on public.chat_call_signals(recipient_id, id);

alter table public.chat_calls enable row level security;
alter table public.chat_call_participants enable row level security;
alter table public.chat_call_signals enable row level security;
revoke all on public.chat_calls, public.chat_call_participants, public.chat_call_signals from public, anon, authenticated;
grant select on public.chat_call_signals to authenticated;
create policy chat_call_signals_recipient on public.chat_call_signals for select to authenticated
  using (recipient_id = auth.uid());

create function public.chat_call_snapshot()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'conversationId', c.conversation_id, 'callerId', c.caller_id,
    'transport', c.transport, 'status', c.status, 'createdAt', c.created_at,
    'startedAt', c.started_at, 'endedAt', c.ended_at, 'endReason', c.end_reason,
    'participants', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.profile_id, 'name', pr.full_name, 'avatar', pr.avatar_url,
      'status', p.status, 'joinedAt', p.joined_at) order by p.invited_at, p.profile_id), '[]'::jsonb)
      from public.chat_call_participants p join public.profiles pr on pr.id=p.profile_id where p.call_id=c.id)
  ) order by c.created_at desc), '[]'::jsonb)
  from public.chat_calls c join public.chat_call_participants mine on mine.call_id=c.id and mine.profile_id=auth.uid()
  where public.chat_can_read(c.conversation_id) and c.created_at > now() - interval '7 days'
    and (c.status <> 'ended' or c.ended_at > now() - interval '1 day');
$$;

create function public.chat_call_access(p_call_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.chat_calls c join public.chat_call_participants p on p.call_id=c.id
    where c.id=p_call_id and c.status in ('ringing','active') and p.profile_id=auth.uid()
      and p.status='joined' and public.chat_can_read(c.conversation_id));
$$;

create function public.chat_call_start(p_conversation_id uuid, p_invitees uuid[], p_transport text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_kind text; v_count integer; v_expected integer;
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  select kind into v_kind from public.chat_conversations where id=p_conversation_id;
  if v_kind is null or (v_kind='direct' and p_transport<>'mesh') or (v_kind='group' and p_transport<>'room') then raise exception 'Invalid call'; end if;
  select count(distinct x) into v_count from unnest(coalesce(p_invitees, array[]::uuid[])) x where x <> auth.uid();
  if v_count < 1 or (p_transport='mesh' and v_count>5) or (p_transport='room' and v_count>31) then raise exception 'Call capacity exceeded'; end if;
  if v_kind='direct' then
    select count(*) into v_expected from public.chat_members where conversation_id=p_conversation_id and profile_id<>auth.uid();
    if v_expected<>1 or v_count<>1 then raise exception 'Invalid direct call'; end if;
  end if;
  if exists(select 1 from unnest(p_invitees) x where x=auth.uid() or not exists (
    select 1 from public.chat_members m join public.profiles pr on pr.id=m.profile_id and pr.status='active'
    join public.chat_conversations c on c.id=m.conversation_id
    where m.conversation_id=p_conversation_id and m.profile_id=x
      and ((c.audience='staff' and pr.role<>'client')
        or (c.audience='client' and public.chat_can_message_client(c.client_id,x))))) then raise exception 'Recipient unavailable'; end if;
  if exists(select 1 from public.chat_call_participants p join public.chat_calls c on c.id=p.call_id
    where p.profile_id=auth.uid() and p.status in ('invited','joined') and c.status<>'ended') then
    raise exception 'Finish or decline your current call first';
  end if;
  update public.chat_calls set status='ended', ended_at=now(), end_reason='no_answer'
    where conversation_id=p_conversation_id and status='ringing' and expires_at<now();
  if exists(select 1 from public.chat_calls where conversation_id=p_conversation_id and status<>'ended') then
    raise exception 'A call is already in progress';
  end if;
  insert into public.chat_calls(conversation_id,caller_id,transport) values(p_conversation_id,auth.uid(),p_transport) returning id into v_id;
  insert into public.chat_call_participants(call_id,profile_id,status,joined_at,heartbeat_at) values(v_id,auth.uid(),'joined',now(),now());
  insert into public.chat_call_participants(call_id,profile_id,status)
    select v_id,x,'invited' from (select distinct unnest(p_invitees) x) targets;
  perform public.chat_signal(p_conversation_id,'call',auth.uid());
  return v_id;
end $$;

create function public.chat_call_act(p_call_id uuid, p_action text)
returns void language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_status text; v_kind text;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or not public.chat_can_read(v_call.conversation_id) then raise exception 'Call unavailable'; end if;
  select status into v_status from public.chat_call_participants where call_id=p_call_id and profile_id=auth.uid();
  select kind into v_kind from public.chat_conversations where id=v_call.conversation_id;
  if v_status is null then raise exception 'Not invited'; end if;
  if p_action='join' and v_status='invited' and v_call.status<>'ended' and v_call.expires_at>now() then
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

create function public.chat_call_invite(p_call_id uuid, p_profile_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_limit integer;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or v_call.status='ended' or not public.chat_call_access(p_call_id)
    or not public.chat_can_read(v_call.conversation_id) then raise exception 'Call unavailable'; end if;
  if (select kind from public.chat_conversations where id=v_call.conversation_id) <> 'group' then raise exception 'Only group calls allow more people'; end if;
  v_limit:=case when v_call.transport='mesh' then 6 else 32 end;
  if (select count(*) from public.chat_call_participants where call_id=p_call_id and status in ('invited','joined'))>=v_limit then raise exception 'Call capacity exceeded'; end if;
  if not exists(select 1 from public.chat_members m join public.profiles pr on pr.id=m.profile_id and pr.status='active'
    join public.chat_conversations c on c.id=m.conversation_id
    where m.conversation_id=v_call.conversation_id and m.profile_id=p_profile_id
      and ((c.audience='staff' and pr.role<>'client')
        or (c.audience='client' and public.chat_can_message_client(c.client_id,p_profile_id)))) then raise exception 'Recipient unavailable'; end if;
  insert into public.chat_call_participants(call_id,profile_id,status) values(p_call_id,p_profile_id,'invited')
    on conflict(call_id,profile_id) do update set status='invited', invited_at=now(), left_at=null;
  perform public.chat_signal(v_call.conversation_id,'call',auth.uid());
end $$;

create function public.chat_call_signal(p_call_id uuid, p_recipient_id uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat uuid;
begin
  select conversation_id into v_chat from public.chat_calls where id=p_call_id and status<>'ended' and transport='mesh';
  if v_chat is null or not public.chat_call_access(p_call_id) or not public.chat_can_read(v_chat)
    or not exists(select 1 from public.chat_call_participants where call_id=p_call_id and profile_id=p_recipient_id and status='joined')
    or octet_length(coalesce(p_payload::text,''))>16000 then raise exception 'Signal unavailable'; end if;
  insert into public.chat_call_signals(call_id,sender_id,recipient_id,payload)
    values(p_call_id,auth.uid(),p_recipient_id,p_payload);
end $$;

create function public.chat_call_fallback(p_call_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_count integer;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or v_call.status='ended' or v_call.transport<>'room'
    or not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  select count(*) into v_count from public.chat_call_participants where call_id=p_call_id and status in ('invited','joined');
  if v_count>6 then
    update public.chat_calls set status='ended', ended_at=now(), end_reason='small_call_limit' where id=p_call_id;
    update public.chat_call_participants set status='left', left_at=now() where call_id=p_call_id and status in ('invited','joined');
    perform public.chat_signal(v_call.conversation_id,'call',auth.uid());
    return 'ended';
  end if;
  update public.chat_calls set transport='mesh' where id=p_call_id;
  perform public.chat_signal(v_call.conversation_id,'call',auth.uid());
  return 'mesh';
end $$;

create function public.chat_call_expire()
returns void language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_chat uuid;
begin
  update public.chat_call_participants p set status='left',left_at=now()
    from public.chat_calls c where c.id=p.call_id and c.status<>'ended'
      and p.status='joined' and p.heartbeat_at<now()-interval '90 seconds';
  for v_id,v_chat in select c.id,c.conversation_id from public.chat_calls c
    where c.status='active' and not exists(select 1 from public.chat_call_participants p where p.call_id=c.id and p.status='joined')
    for update loop
    update public.chat_calls set status='ended',ended_at=now(),end_reason='disconnected' where id=v_id;
    perform public.chat_signal(v_chat,'call',auth.uid());
  end loop;
  for v_id,v_chat in select id,conversation_id from public.chat_calls
    where status='ringing' and expires_at<now() for update loop
    update public.chat_calls set status='ended',ended_at=now(),end_reason='no_answer' where id=v_id;
    update public.chat_call_participants set status='left',left_at=now() where call_id=v_id and status in ('invited','joined');
    perform public.chat_signal(v_chat,'call',auth.uid());
  end loop;
end $$;

create function public.chat_call_heartbeat(p_call_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_call_participants p set heartbeat_at=now()
    from public.chat_calls c where c.id=p.call_id and c.id=p_call_id and c.status<>'ended'
      and p.profile_id=auth.uid() and p.status='joined' and public.chat_can_read(c.conversation_id);
end $$;

create function public.chat_call_record_end()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_label text;
begin
  if old.status<>'ended' and new.status='ended' then
    v_label:=case new.end_reason
      when 'no_answer' then 'Missed voice call'
      when 'declined' then 'Voice call declined'
      when 'small_call_limit' then 'Voice call ended: six-person direct call limit'
      when 'disconnected' then 'Voice call disconnected'
      else 'Voice call ended' end;
    if new.started_at is not null then
      v_label:=v_label || ' · ' || floor(extract(epoch from (new.ended_at-new.started_at)))::integer::text || ' sec';
    end if;
    insert into public.chat_messages(conversation_id,sender_id,kind,body)
      values(new.conversation_id,new.caller_id,'system',v_label);
  end if;
  return null;
end $$;
create trigger chat_call_record_end after update of status on public.chat_calls
for each row execute function public.chat_call_record_end();
revoke all on function public.chat_call_record_end() from public,anon,authenticated;

revoke all on function public.chat_call_snapshot(), public.chat_call_access(uuid),
  public.chat_call_start(uuid,uuid[],text), public.chat_call_act(uuid,text),
  public.chat_call_invite(uuid,uuid), public.chat_call_signal(uuid,uuid,jsonb),
  public.chat_call_fallback(uuid), public.chat_call_expire(), public.chat_call_heartbeat(uuid) from public,anon;
grant execute on function public.chat_call_snapshot(), public.chat_call_access(uuid),
  public.chat_call_start(uuid,uuid[],text), public.chat_call_act(uuid,text),
  public.chat_call_invite(uuid,uuid), public.chat_call_signal(uuid,uuid,jsonb),
  public.chat_call_fallback(uuid), public.chat_call_expire(), public.chat_call_heartbeat(uuid) to authenticated;

do $$ begin
  if not exists(select 1 from pg_publication where pubname='supabase_realtime') then
    raise exception 'Supabase Realtime publication is missing';
  end if;
  if not exists(select 1 from pg_publication where pubname='supabase_realtime' and puballtables)
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_call_signals') then
    alter publication supabase_realtime add table public.chat_call_signals;
  end if;
end $$;
commit;
