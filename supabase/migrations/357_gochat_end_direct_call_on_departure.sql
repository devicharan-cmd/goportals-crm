-- End a two-person direct call when either joined participant leaves, including
-- heartbeat expiry. Expanded calls retain their existing group behavior.
begin;

create function public.chat_end_direct_on_departure()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_conversation uuid;
begin
  if old.status <> 'joined' or new.status <> 'left' then return null; end if;

  update public.chat_calls c
    set status='ended', ended_at=now(),
      end_reason=case when new.heartbeat_at < now() - interval '90 seconds'
        then 'disconnected' else 'completed' end
    where c.id=new.call_id and c.status='active'
      and exists(select 1 from public.chat_conversations v
        where v.id=c.conversation_id and v.kind='direct')
      and (select count(*) from public.chat_call_participants p where p.call_id=c.id)=2
    returning c.conversation_id into v_conversation;

  if v_conversation is not null then
    update public.chat_call_participants set status='left', left_at=now()
      where call_id=new.call_id and status in ('invited','joined');
    perform public.chat_signal(v_conversation,'call',new.profile_id);
  end if;
  return null;
end $$;

revoke all on function public.chat_end_direct_on_departure() from public, anon, authenticated;
create trigger chat_end_direct_on_departure after update of status on public.chat_call_participants
  for each row when (old.status='joined' and new.status='left')
  execute function public.chat_end_direct_on_departure();
notify pgrst, 'reload schema';
commit;
