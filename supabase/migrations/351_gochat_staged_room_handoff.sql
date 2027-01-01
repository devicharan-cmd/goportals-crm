-- Prepare a LiveKit room alongside an existing mesh before switching media.
begin;

-- Small group-chat calls can start on the same mesh transport as direct calls.
create or replace function public.chat_call_start(p_conversation_id uuid, p_invitees uuid[], p_transport text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_kind text; v_count integer; v_expected integer;
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  select kind into v_kind from public.chat_conversations where id=p_conversation_id;
  if v_kind is null or p_transport not in ('mesh','room') or (v_kind='direct' and p_transport<>'mesh') then
    raise exception 'Invalid call';
  end if;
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

create table public.chat_call_handoffs (
  call_id uuid primary key references public.chat_calls(id) on delete cascade,
  generation uuid not null default gen_random_uuid(),
  state text not null check (state in ('pending', 'committed', 'failed')),
  invitees uuid[] not null default '{}',
  ready uuid[] not null default '{}',
  deadline timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.chat_call_handoffs enable row level security;
revoke all on public.chat_call_handoffs from public, anon, authenticated;

alter function public.chat_call_invite(uuid,uuid) rename to chat_call_invite_original;
revoke all on function public.chat_call_invite_original(uuid,uuid) from public, anon, authenticated;

create function public.chat_call_invite(p_call_id uuid, p_profile_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare c public.chat_calls%rowtype; h public.chat_call_handoffs%rowtype; n integer;
begin
  select * into c from public.chat_calls where id=p_call_id for update;
  if c.id is null or c.status='ended' or not public.chat_call_access(p_call_id)
    or p_profile_id=auth.uid() or not public.chat_call_eligible(p_call_id,p_profile_id) then
    raise exception 'Recipient unavailable';
  end if;
  if exists(select 1 from public.chat_call_participants where call_id=p_call_id
    and profile_id=p_profile_id and status in ('joined','invited')) then raise exception 'Already added to the call'; end if;
  select count(*) into n from public.chat_call_participants where call_id=p_call_id and status in ('joined','invited');
  select * into h from public.chat_call_handoffs where call_id=p_call_id;
  if h.state='pending' and h.deadline<=now() then
    update public.chat_call_handoffs set state='failed', updated_at=now() where call_id=p_call_id;
    h.state := 'failed';
  end if;
  if c.transport='mesh' and (n>=6 or h.state='pending') then
    if n + (case when h.state='pending' then cardinality(h.invitees) else 0 end) >=32 then
      raise exception 'Call capacity exceeded';
    end if;
    if h.state='pending' then
      if p_profile_id=any(h.invitees) then raise exception 'Already added to the call'; end if;
      update public.chat_call_handoffs set invitees=array_append(invitees,p_profile_id), updated_at=now() where call_id=p_call_id;
    else
      insert into public.chat_call_handoffs(call_id,state,invitees,deadline)
        values(p_call_id,'pending',array[p_profile_id],now()+interval '45 seconds')
        on conflict(call_id) do update set generation=gen_random_uuid(), state='pending',
          invitees=excluded.invitees, ready='{}', deadline=excluded.deadline, updated_at=now();
    end if;
    return;
  end if;
  perform public.chat_call_invite_original(p_call_id,p_profile_id);
end $$;

-- Only joined participants can prepare or acknowledge a room. The final
-- acknowledgement commits the transport and delivers queued invitations.
create function public.chat_call_handoff(p_call_id uuid, p_generation uuid default null, p_ready boolean default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.chat_calls%rowtype; h public.chat_call_handoffs%rowtype; missing boolean; recipient uuid;
begin
  select * into c from public.chat_calls where id=p_call_id for update;
  if c.id is null or c.status='ended' or not public.chat_call_access(p_call_id) or not exists(select 1 from public.chat_call_participants
    where call_id=p_call_id and profile_id=auth.uid() and status='joined') then
    raise exception 'Call unavailable';
  end if;
  select * into h from public.chat_call_handoffs where call_id=p_call_id;
  if h.call_id is null then return jsonb_build_object('state','none'); end if;
  if c.transport='mesh' and h.state='committed' then return jsonb_build_object('state','none'); end if;
  if h.state='pending' and h.deadline<=now() then
    update public.chat_call_handoffs set state='failed', updated_at=now() where call_id=p_call_id;
    h.state := 'failed';
  end if;
  if h.state='pending' and p_ready is false and p_generation=h.generation then
    update public.chat_call_handoffs set ready=array_remove(ready,auth.uid()), updated_at=now() where call_id=p_call_id;
  end if;
  if h.state='pending' and p_ready and p_generation=h.generation then
    update public.chat_call_handoffs set ready=(select array_agg(distinct x) from unnest(array_append(ready,auth.uid())) x), updated_at=now()
      where call_id=p_call_id returning * into h;
    select exists(select 1 from public.chat_call_participants where call_id=p_call_id and status='joined'
      and not(profile_id=any(h.ready))) into missing;
    if not missing then
      -- Revalidate queued recipients before exposing the new transport.
      foreach recipient in array h.invitees loop
        if not public.chat_call_eligible(p_call_id,recipient) then
          update public.chat_call_handoffs set state='failed', updated_at=now() where call_id=p_call_id;
          h.state := 'failed';
          return jsonb_build_object('state',h.state,'generation',h.generation);
        end if;
      end loop;
      update public.chat_calls set transport='room' where id=p_call_id;
      foreach recipient in array h.invitees loop
        perform public.chat_call_invite_original(p_call_id,recipient);
      end loop;
      update public.chat_call_handoffs set state='committed', updated_at=now() where call_id=p_call_id;
      h.state := 'committed';
    end if;
  end if;
  return jsonb_build_object('state',h.state,'generation',h.generation);
end $$;

revoke all on function public.chat_call_invite(uuid,uuid), public.chat_call_handoff(uuid,uuid,boolean) from public,anon;
grant execute on function public.chat_call_invite(uuid,uuid), public.chat_call_handoff(uuid,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
