-- Preserve the invitation window for people added to an active call.
-- Keep a group call running while any joined participant remains.
begin;

create or replace function public.chat_call_act(p_call_id uuid, p_action text)
returns void language plpgsql security definer set search_path=public as $$
declare v_call public.chat_calls%rowtype; v_status text; v_kind text;
begin
  select * into v_call from public.chat_calls where id=p_call_id for update;
  if v_call.id is null or not public.chat_can_read(v_call.conversation_id) then raise exception 'Call unavailable'; end if;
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

revoke all on function public.chat_call_act(uuid,text) from public,anon;
grant execute on function public.chat_call_act(uuid,text) to authenticated;
commit;
