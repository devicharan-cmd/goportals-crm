-- Delete selected group messages only for their original sender.
begin;

create function public.chat_delete_own_group_messages(p_conversation_id uuid, p_message_ids uuid[])
returns void language plpgsql security definer set search_path=public as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null or coalesce(cardinality(p_message_ids),0)=0
    or not public.chat_can_read(p_conversation_id)
    or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
  then raise exception 'Messages cannot be deleted'; end if;

  -- Lock and validate the entire selection before changing any message.
  perform id from public.chat_messages
    where id=any(p_message_ids) and conversation_id=p_conversation_id
      and sender_id=v_user and deleted_at is null and kind<>'system'
    order by id for update;
  get diagnostics v_count = row_count;
  if v_count <> (select count(distinct id) from unnest(p_message_ids) as ids(id))
    or v_count <> cardinality(p_message_ids)
  then raise exception 'Only your own messages can be deleted'; end if;

  delete from public.chat_reactions where message_id=any(p_message_ids);
  delete from public.chat_poll_options where message_id=any(p_message_ids);
  update public.chat_messages set deleted_at=now(), body='', reply_to=null,
    attachment_path=null, attachment_name=null, attachment_type=null, attachment_size=null,
    attachment_thumbnail=null, attachment_page_count=null
    where id=any(p_message_ids);

  -- The events table keeps one latest event per recipient. Signal the whole batch.
  perform public.chat_signal(p_conversation_id,'message_batch_deleted',v_user);
end $$;

-- Route older single-delete callers through the same group permission checks.
create or replace function public.chat_delete_message(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat uuid;
begin
  select m.conversation_id into v_chat from public.chat_messages m
    join public.chat_conversations c on c.id=m.conversation_id
    where m.id=p_message_id and c.kind='group';
  if found then
    perform public.chat_delete_own_group_messages(v_chat,array[p_message_id]);
    return;
  end if;
  update public.chat_messages set deleted_at=now(),body='',attachment_path=null,attachment_name=null,
    attachment_type=null,attachment_size=null,attachment_thumbnail=null,attachment_page_count=null
    where id=p_message_id and sender_id=auth.uid() and deleted_at is null and kind<>'system'
      and public.chat_can_read(conversation_id);
  if not found then raise exception 'Message cannot be deleted'; end if;
end $$;

create function public.chat_deleted_message_ids(p_conversation_id uuid, p_message_ids uuid[])
returns uuid[] language sql stable security definer set search_path=public as $$
  select coalesce(array_agg(id),'{}'::uuid[]) from public.chat_messages
  where conversation_id=p_conversation_id and id=any(p_message_ids)
    and deleted_at is not null and public.chat_message_visible(id);
$$;

revoke all on function public.chat_delete_own_group_messages(uuid,uuid[]),
  public.chat_deleted_message_ids(uuid,uuid[]) from public,anon;
grant execute on function public.chat_delete_own_group_messages(uuid,uuid[]),
  public.chat_deleted_message_ids(uuid,uuid[]) to authenticated;
notify pgrst, 'reload schema';
commit;
