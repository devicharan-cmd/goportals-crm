begin;

-- Register the caption and verified file together. Only the verification API may call this.
create function public.chat_register_file_with_caption(
  p_sender uuid,p_conversation uuid,p_message uuid,p_path text,p_name text,
  p_type text,p_size bigint,p_kind text,p_sha256 text,p_thumbnail text,p_page_count integer,p_caption text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb; already_exists boolean;
begin
  if length(coalesce(p_caption,'')) > 10000 then raise exception 'Caption too long'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_message::text,1));
  select exists(select 1 from public.chat_messages where id=p_message) into already_exists;
  result := public.chat_register_file_with_card(p_sender,p_conversation,p_message,p_path,p_name,
    p_type,p_size,p_kind,p_sha256,p_thumbnail,p_page_count);
  if not already_exists then
    update public.chat_messages set body=trim(coalesce(p_caption,''))
      where id=p_message and sender_id=p_sender and conversation_id=p_conversation;
  end if;
  return result;
end $$;
revoke all on function public.chat_register_file_with_caption(uuid,uuid,uuid,text,text,text,bigint,text,text,text,integer,text)
  from public,anon,authenticated;
grant execute on function public.chat_register_file_with_caption(uuid,uuid,uuid,text,text,text,bigint,text,text,text,integer,text)
  to service_role;
notify pgrst,'reload schema';
commit;
