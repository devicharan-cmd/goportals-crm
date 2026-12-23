-- Forward a file and its optional caption to multiple accessible conversations.
begin;

create function public.chat_forward_file(p_message_id uuid, p_to uuid[], p_caption text)
returns void language plpgsql security definer set search_path=public as $$
declare source public.chat_messages%rowtype; destination uuid;
begin
  select * into source from public.chat_messages where id=p_message_id;
  if source.id is null or source.deleted_at is not null
    or source.kind not in ('image','video','document') or source.attachment_path is null
    or not public.chat_message_visible(source.id) then
    raise exception 'File unavailable';
  end if;
  if coalesce(cardinality(p_to),0)=0 or array_position(p_to,null) is not null
    or length(coalesce(p_caption,''))>10000 then
    raise exception 'Invalid forwarding details';
  end if;
  -- Validate every destination before inserting any messages.
  foreach destination in array p_to loop
    if not public.chat_can_read(destination) then raise exception 'Conversation unavailable'; end if;
  end loop;
  for destination in select distinct unnest(p_to) loop
    insert into public.chat_messages(conversation_id,sender_id,kind,body,attachment_path,
      attachment_name,attachment_type,attachment_size,attachment_thumbnail,attachment_page_count,forwarded_from)
    values(destination,auth.uid(),source.kind,trim(coalesce(p_caption,'')),source.attachment_path,
      source.attachment_name,source.attachment_type,source.attachment_size,
      source.attachment_thumbnail,source.attachment_page_count,source.id);
    update public.chat_conversations set updated_at=now() where id=destination;
  end loop;
end $$;

revoke all on function public.chat_forward_file(uuid,uuid[],text) from public,anon;
grant execute on function public.chat_forward_file(uuid,uuid[],text) to authenticated;
notify pgrst,'reload schema';
commit;
