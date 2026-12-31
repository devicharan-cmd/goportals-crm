-- Deliver short-lived call reactions to joined participants.
begin;
create or replace function public.chat_call_react(p_call_id uuid, p_emoji text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_emoji not in ('👍','❤️','😂','😮','😢','🙏') or p_emoji is null then
    raise exception 'Reaction unavailable';
  end if;
  if not exists(select 1 from public.chat_calls c join public.chat_call_participants p on p.call_id=c.id
    where c.id=p_call_id and c.status='active' and p.profile_id=auth.uid() and p.status='joined'
      and public.chat_can_read(c.conversation_id)) then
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
revoke all on function public.chat_call_react(uuid,text) from public,anon;
grant execute on function public.chat_call_react(uuid,text) to authenticated;
commit;
