-- Allow direct calls to use the room service when peer connectivity fails.
begin;

alter table public.chat_calls add column relay_attempted boolean not null default false;

create function public.chat_call_use_room(p_call_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or v_call.status='ended' or not public.chat_call_access(p_call_id) then
    raise exception 'Call unavailable';
  end if;
  if v_call.transport='room' then return 'room'; end if;
  if (select kind from public.chat_conversations where id=v_call.conversation_id)<>'direct'
    or v_call.relay_attempted or
    (select count(*) from public.chat_call_participants where call_id=p_call_id and status in ('joined','invited'))>6 then
    raise exception 'Relay fallback unavailable';
  end if;
  update public.chat_calls set transport='room', relay_attempted=true where id=p_call_id;
  return 'room';
end $$;

-- A failed relay attempt must not switch back to the already failed mesh.
create or replace function public.chat_call_fallback(p_call_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_count integer;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or v_call.status='ended' or v_call.transport<>'room'
    or not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  select count(*) into v_count from public.chat_call_participants
    where call_id=p_call_id and status in ('invited','joined');
  if v_call.relay_attempted or v_count>6 then
    update public.chat_calls set status='ended', ended_at=now(),
      end_reason=case when v_call.relay_attempted then 'relay_unavailable' else 'small_call_limit' end
      where id=p_call_id;
    update public.chat_call_participants set status='left', left_at=now()
      where call_id=p_call_id and status in ('invited','joined');
    perform public.chat_signal(v_call.conversation_id,'call',auth.uid());
    return 'ended';
  end if;
  update public.chat_calls set transport='mesh' where id=p_call_id;
  perform public.chat_signal(v_call.conversation_id,'call',auth.uid());
  return 'mesh';
end $$;

revoke all on function public.chat_call_use_room(uuid) from public, anon;
grant execute on function public.chat_call_use_room(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
