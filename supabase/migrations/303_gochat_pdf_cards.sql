begin;

alter table public.chat_messages add column attachment_page_count integer
  check (attachment_page_count is null or attachment_page_count between 1 and 1000000);

-- Register through the existing verified-file function in the same transaction.
create function public.chat_register_file_with_card(
  p_sender uuid,p_conversation uuid,p_message uuid,p_path text,p_name text,
  p_type text,p_size bigint,p_kind text,p_sha256 text,p_thumbnail text,p_page_count integer
) returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if p_page_count is not null and (p_type <> 'application/pdf' or p_kind <> 'document'
    or p_page_count not between 1 and 1000000) then raise exception 'Invalid page count'; end if;
  if p_thumbnail is not null and not (p_kind='video' or (p_kind='document' and p_type='application/pdf')) then
    raise exception 'Invalid thumbnail';
  end if;
  if p_thumbnail is not null and (length(p_thumbnail)>65536 or
    p_thumbnail !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then raise exception 'Invalid thumbnail'; end if;
  result := public.chat_register_verified_file(p_sender,p_conversation,p_message,p_path,p_name,
    p_type,p_size,p_kind,p_sha256,case when p_kind='video' then p_thumbnail end);
  if p_kind='document' and p_type='application/pdf' then
    update public.chat_messages set attachment_thumbnail=p_thumbnail, attachment_page_count=p_page_count
      where id=(result->>'id')::uuid and sender_id=p_sender and deleted_at is null;
  end if;
  return result;
end $$;
revoke all on function public.chat_register_file_with_card(uuid,uuid,uuid,text,text,text,bigint,text,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.chat_register_file_with_card(uuid,uuid,uuid,text,text,text,bigint,text,text,text,integer)
  to service_role;

create or replace function public.chat_forward(p_message_id uuid,p_to uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare s public.chat_messages%rowtype; v_id uuid;
begin
  select * into s from public.chat_messages where id=p_message_id;
  if s.id is null or s.deleted_at is not null or s.kind not in ('text','image','video','document')
    or not public.chat_can_read(s.conversation_id) or not public.chat_can_read(p_to)
    then raise exception 'Forward unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,attachment_path,
    attachment_name,attachment_type,attachment_size,attachment_thumbnail,attachment_page_count,forwarded_from)
    values(p_to,auth.uid(),s.kind,s.body,s.attachment_path,s.attachment_name,s.attachment_type,
      s.attachment_size,s.attachment_thumbnail,s.attachment_page_count,p_message_id) returning id into v_id;
  update public.chat_conversations set updated_at=now() where id=p_to;
  return v_id;
end $$;

create or replace function public.chat_delete_message(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_messages set deleted_at=now(),body='',attachment_path=null,attachment_name=null,
    attachment_type=null,attachment_size=null,attachment_thumbnail=null,attachment_page_count=null
  where id=p_message_id and sender_id=auth.uid() and deleted_at is null and kind<>'system'
    and public.chat_can_read(conversation_id);
  if not found then raise exception 'Message cannot be deleted'; end if;
end $$;

create or replace function public.chat_file_message_fields(p_id uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('attachmentSize',case when deleted_at is null then attachment_size end,
    'attachmentThumbnail',case when deleted_at is null then attachment_thumbnail end,
    'attachmentPageCount',case when deleted_at is null then attachment_page_count end)
  from public.chat_messages where id=p_id and public.chat_can_read(conversation_id);
$$;
revoke all on function public.chat_file_message_fields(uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
