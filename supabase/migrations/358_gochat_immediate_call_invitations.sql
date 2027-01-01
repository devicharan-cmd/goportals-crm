-- Deliver invitations immediately while the existing call prepares its room.
begin;
create or replace function public.chat_call_invite(p_call_id uuid, p_profile_id uuid)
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
    if n >=32 then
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
    insert into public.chat_call_participants(call_id,profile_id,status)
      values(p_call_id,p_profile_id,'invited')
      on conflict(call_id,profile_id) do update set status='invited', invited_at=now(), left_at=null;
    return;
  end if;
  perform public.chat_call_invite_original(p_call_id,p_profile_id);
end $$;

-- Only joined participants can prepare or acknowledge a room. The final
-- acknowledgement commits the transport and delivers queued invitations.
create or replace function public.chat_call_handoff(p_call_id uuid, p_generation uuid default null, p_ready boolean default null)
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
        if not exists(select 1 from public.chat_call_participants where call_id=p_call_id
          and profile_id=recipient and status in ('invited','joined')) then
          perform public.chat_call_invite_original(p_call_id,recipient);
        end if;
      end loop;
      update public.chat_call_handoffs set state='committed', updated_at=now() where call_id=p_call_id;
      h.state := 'committed';
    end if;
  end if;
  return jsonb_build_object('state',h.state,'generation',h.generation);
end $$;


-- Never allow a seventh participant to join the mesh before the handoff.
create function public.chat_guard_mesh_join() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.status='joined' and old.status<>'joined' then
    perform 1 from public.chat_calls where id=new.call_id for update;
    if exists(select 1 from public.chat_calls where id=new.call_id and transport='mesh')
      and (select count(*) from public.chat_call_participants where call_id=new.call_id and status='joined' and profile_id<>new.profile_id)>=6 then
      raise exception 'Call is preparing for another participant';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.chat_guard_mesh_join() from public, anon, authenticated;
create trigger chat_guard_mesh_join before update of status on public.chat_call_participants
  for each row execute function public.chat_guard_mesh_join();
notify pgrst, 'reload schema';
commit;

