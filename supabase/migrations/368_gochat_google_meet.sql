-- Google Meet spaces are owned by the server's configured organizer.
begin;
create table public.chat_google_meet_spaces (
  call_id uuid primary key references public.chat_calls(id) on delete cascade,
  space_name text not null unique,
  meeting_uri text not null,
  members jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.chat_google_meet_spaces enable row level security;
revoke all on public.chat_google_meet_spaces from public, anon, authenticated;
grant select, insert, update, delete on public.chat_google_meet_spaces to service_role;

create function public.chat_google_meet_set_member(p_call_id uuid, p_profile_id uuid, p_member text)
returns void language sql security definer set search_path=public as $$
  update public.chat_google_meet_spaces
  set members=case when p_member is null then members - p_profile_id::text
    else jsonb_set(members,array[p_profile_id::text],to_jsonb(p_member),true) end
  where call_id=p_call_id;
$$;
revoke all on function public.chat_google_meet_set_member(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.chat_google_meet_set_member(uuid,uuid,text) to service_role;

-- Resolve only active members of a conversation the caller can read.
create function public.chat_google_meet_link_members(p_conversation_id uuid, p_ids uuid[])
returns table(id uuid, email text) language sql stable security definer set search_path=public as $$
  select p.id,p.email from public.chat_members m join public.profiles p on p.id=m.profile_id
  where m.conversation_id=p_conversation_id and p.id=any(p_ids) and p.status='active'
    and public.chat_can_read(p_conversation_id);
$$;
revoke all on function public.chat_google_meet_link_members(uuid,uuid[]) from public,anon;
grant execute on function public.chat_google_meet_link_members(uuid,uuid[]) to authenticated;

-- Meet invitations do not use the WebRTC/LiveKit handoff.
create function public.chat_google_meet_invite(p_call_id uuid, p_profile_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare c public.chat_calls%rowtype;
begin
  select * into c from public.chat_calls where id=p_call_id for update;
  if c.id is null or c.media_type<>'video' or c.status='ended'
    or not public.chat_call_access(p_call_id) or p_profile_id=auth.uid()
    or not public.chat_call_eligible(p_call_id,p_profile_id) then
    raise exception 'Recipient unavailable';
  end if;
  if exists(select 1 from public.chat_call_participants where call_id=p_call_id
    and profile_id=p_profile_id and status in ('joined','invited')) then
    raise exception 'Already added to the call';
  end if;
  if (select count(*) from public.chat_call_participants where call_id=p_call_id
    and status in ('joined','invited'))>=32 then raise exception 'Call capacity exceeded'; end if;
  insert into public.chat_call_participants(call_id,profile_id,status)
    values(p_call_id,p_profile_id,'invited')
    on conflict(call_id,profile_id) do update set status='invited', invited_at=now(), left_at=null;
end $$;
revoke all on function public.chat_google_meet_invite(uuid,uuid) from public, anon;
grant execute on function public.chat_google_meet_invite(uuid,uuid) to authenticated;

-- The six-peer guard applies only to native voice transport.
create or replace function public.chat_guard_mesh_join() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.status='joined' and old.status<>'joined' then
    perform 1 from public.chat_calls where id=new.call_id for update;
    if exists(select 1 from public.chat_calls where id=new.call_id and transport='mesh' and media_type='voice')
      and (select count(*) from public.chat_call_participants where call_id=new.call_id
        and status='joined' and profile_id<>new.profile_id)>=6 then
      raise exception 'Call is preparing for another participant';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.chat_guard_mesh_join() from public, anon, authenticated;

create function public.chat_voice_signal_only() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if exists(select 1 from public.chat_calls where id=new.call_id and media_type='video') then
    raise exception 'Video calls use Google Meet';
  end if;
  return new;
end $$;
revoke all on function public.chat_voice_signal_only() from public,anon,authenticated;
create trigger chat_voice_signal_only before insert on public.chat_call_signals
  for each row execute function public.chat_voice_signal_only();
notify pgrst, 'reload schema';
commit;
