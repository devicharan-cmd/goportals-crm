-- Delete a personal chat for its owner across devices. Keep the other member's history.
begin;
create function public.chat_delete_personal(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform 1 from public.chat_conversations
    where id=p_conversation_id and kind='direct' for update;
  if not found or auth.uid() is null or not public.chat_can_read(p_conversation_id) then
    raise exception 'Personal chat unavailable';
  end if;
  perform public.chat_set_preference(p_conversation_id,'clear');
  perform public.chat_set_preference(p_conversation_id,'unpin');
  insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id)
    values(auth.uid(),p_conversation_id,'personal_chat_deleted',auth.uid())
  on conflict(profile_id) do update set conversation_id=excluded.conversation_id,event_kind=excluded.event_kind,
    actor_id=excluded.actor_id,is_typing=null,message_id=null,version=chat_events.version+1,updated_at=now();
end $$;
revoke all on function public.chat_delete_personal(uuid) from public,anon;
grant execute on function public.chat_delete_personal(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
