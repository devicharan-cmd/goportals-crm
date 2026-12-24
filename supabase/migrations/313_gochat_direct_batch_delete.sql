-- Direct-chat deletion uses the realtime batch signal.
begin;

create function public.chat_delete_own_direct_messages(p_conversation_id uuid, p_message_ids uuid[])
returns void language plpgsql security definer set search_path=public as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null or coalesce(cardinality(p_message_ids),0)=0
    or not public.chat_can_read(p_conversation_id)
    or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='direct')
  then raise exception 'Messages cannot be deleted'; end if;

  perform id from public.chat_messages
    where id=any(p_message_ids) and conversation_id=p_conversation_id
      and sender_id=v_user and deleted_at is null and kind<>'system'
    order by id for update;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_message_ids) then
    raise exception 'Only your own messages can be deleted';
  end if;

  delete from public.chat_reactions where message_id=any(p_message_ids);
  delete from public.chat_poll_options where message_id=any(p_message_ids);
  update public.chat_messages set deleted_at=now(), body='', reply_to=null,
    attachment_path=null, attachment_name=null, attachment_type=null, attachment_size=null,
    attachment_thumbnail=null, attachment_page_count=null
    where id=any(p_message_ids);

  perform public.chat_signal(p_conversation_id,'message_batch_deleted',v_user);
end $$;

revoke all on function public.chat_delete_own_direct_messages(uuid,uuid[]) from public,anon;
grant execute on function public.chat_delete_own_direct_messages(uuid,uuid[]) to authenticated;
notify pgrst, 'reload schema';
commit;
