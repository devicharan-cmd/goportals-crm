-- GoChat private file storage, typing indicators and messaging features.
begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chat-files','chat-files',false,26214400,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create table public.chat_typing (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key(conversation_id,profile_id)
);
alter table public.chat_typing enable row level security;
revoke all on public.chat_typing from anon;

create function public.chat_set_typing(p_conversation_id uuid,p_typing boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if p_typing then
    insert into public.chat_typing(conversation_id,profile_id,updated_at) values(p_conversation_id,auth.uid(),now())
    on conflict(conversation_id,profile_id) do update set updated_at=now();
  else delete from public.chat_typing where conversation_id=p_conversation_id and profile_id=auth.uid(); end if;
end $$;

create function public.chat_typing_now(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then
    (select coalesce(jsonb_agg(p.full_name),'[]'::jsonb) from public.chat_typing t join public.profiles p on p.id=t.profile_id
      where t.conversation_id=p_conversation_id and t.profile_id<>auth.uid() and t.updated_at>now()-interval '5 seconds')
  else '[]'::jsonb end;
$$;

create policy chat_files_select on storage.objects for select to authenticated
using(bucket_id='chat-files' and (exists(select 1 from public.chat_messages m where m.attachment_path=name and m.deleted_at is null and public.chat_can_read(m.conversation_id))
  or exists(select 1 from public.chat_conversations c where c.image_path=name and public.chat_can_read(c.id))));
create policy chat_files_insert on storage.objects for insert to authenticated
with check(bucket_id='chat-files' and public.chat_can_read(public.try_uuid((storage.foldername(name))[1]))
  and (storage.foldername(name))[2]=auth.uid()::text);

create function public.chat_post_attachment(p_conversation_id uuid,p_path text,p_name text,p_type text,p_size bigint,p_body text default '')
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_kind text;
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if p_type in ('image/jpeg','image/png','image/webp','image/gif') then v_kind:='image';
  elsif p_type in ('application/pdf','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document') then v_kind:='document';
  else raise exception 'File type unavailable'; end if;
  if p_size < 1 or p_size > 26214400 or length(p_name) > 255 or length(p_body) > 10000
    or p_path !~ ('^' || p_conversation_id::text || '/' || auth.uid()::text || '/[0-9a-f-]{36}$') then raise exception 'Invalid attachment'; end if;
  if not exists(select 1 from storage.objects where bucket_id='chat-files' and name=p_path and metadata->>'mimetype'=p_type and (metadata->>'size')::bigint=p_size) then raise exception 'Upload unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,attachment_path,attachment_name,attachment_type,attachment_size)
  values(p_conversation_id,auth.uid(),v_kind,p_body,p_path,p_name,p_type,p_size) returning id into v_id;
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
  return v_id;
end $$;

create function public.chat_edit_message(p_message_id uuid,p_body text)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_messages set body=trim(p_body),edited_at=now()
  where id=p_message_id and sender_id=auth.uid() and kind='text' and deleted_at is null
    and created_at > now()-interval '15 minutes' and public.chat_can_read(conversation_id)
    and length(trim(coalesce(p_body,''))) between 1 and 10000;
  if not found then raise exception 'Message cannot be edited'; end if;
end $$;

create function public.chat_delete_message(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_messages set deleted_at=now(),body='',attachment_path=null
  where id=p_message_id and sender_id=auth.uid() and deleted_at is null and kind<>'system'
    and public.chat_can_read(conversation_id);
  if not found then raise exception 'Message cannot be deleted'; end if;
end $$;

create function public.chat_react(p_message_id uuid,p_emoji text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.chat_messages where id=p_message_id and deleted_at is null and public.chat_can_read(conversation_id)) then raise exception 'Message unavailable'; end if;
  if p_emoji is null or p_emoji='' then delete from public.chat_reactions where message_id=p_message_id and profile_id=auth.uid();
  elsif length(p_emoji) between 1 and 16 then
    insert into public.chat_reactions(message_id,profile_id,emoji) values(p_message_id,auth.uid(),p_emoji)
    on conflict(message_id,profile_id) do update set emoji=excluded.emoji;
  else raise exception 'Invalid reaction'; end if;
end $$;

create function public.chat_forward(p_message_id uuid,p_to uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_source public.chat_messages%rowtype; v_id uuid;
begin
  select * into v_source from public.chat_messages where id=p_message_id;
  if v_source.id is null or v_source.deleted_at is not null or v_source.kind not in ('text','image','document')
    or not public.chat_can_read(v_source.conversation_id) or not public.chat_can_read(p_to) then raise exception 'Forward unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,attachment_path,attachment_name,attachment_type,attachment_size,forwarded_from)
  values(p_to,auth.uid(),v_source.kind,v_source.body,v_source.attachment_path,v_source.attachment_name,v_source.attachment_type,v_source.attachment_size,p_message_id) returning id into v_id;
  update public.chat_conversations set updated_at=now() where id=p_to;
  return v_id;
end $$;

create function public.chat_create_poll(p_conversation_id uuid,p_question text,p_options text[])
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if not public.chat_can_read(p_conversation_id) or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group') then raise exception 'Group unavailable'; end if;
  if length(trim(coalesce(p_question,''))) not between 1 and 500 or coalesce(array_length(p_options,1),0) not between 2 and 12
    or exists(select 1 from unnest(p_options) x where length(trim(coalesce(x,''))) not between 1 and 200) then raise exception 'Invalid poll'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(p_conversation_id,auth.uid(),'poll',trim(p_question)) returning id into v_id;
  insert into public.chat_poll_options(message_id,label,sort_order) select v_id,trim(x),ord::integer from unnest(p_options) with ordinality t(x,ord);
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
  return v_id;
end $$;

create function public.chat_vote(p_option_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.chat_poll_options o join public.chat_messages m on m.id=o.message_id
    where o.id=p_option_id and m.deleted_at is null and public.chat_can_read(m.conversation_id)) then raise exception 'Poll unavailable'; end if;
  if exists(select 1 from public.chat_poll_votes where option_id=p_option_id and profile_id=auth.uid()) then
    delete from public.chat_poll_votes where option_id=p_option_id and profile_id=auth.uid();
  else
    insert into public.chat_poll_votes(option_id,profile_id) values(p_option_id,auth.uid());
  end if;
end $$;

create function public.chat_rename_group(p_conversation_id uuid,p_title text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_is_admin(p_conversation_id) or length(trim(coalesce(p_title,''))) not between 1 and 100 then raise exception 'Group admin required'; end if;
  update public.chat_conversations set title=trim(p_title) where id=p_conversation_id and kind='group';
  if not found then raise exception 'Group unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(p_conversation_id,auth.uid(),'system','changed the group name');
end $$;

create function public.chat_set_group_image(p_conversation_id uuid,p_path text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_is_admin(p_conversation_id) or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group') then raise exception 'Group admin required'; end if;
  if p_path is not null and (p_path !~ ('^' || p_conversation_id::text || '/' || auth.uid()::text || '/[0-9a-f-]{36}$')
    or not exists(select 1 from storage.objects where bucket_id='chat-files' and name=p_path and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp','image/gif'))) then raise exception 'Image unavailable'; end if;
  update public.chat_conversations set image_path=p_path where id=p_conversation_id;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(p_conversation_id,auth.uid(),'system','changed the group image');
end $$;

create function public.chat_leave_group(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_can_read(p_conversation_id) or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group' and created_by<>auth.uid()) then raise exception 'Cannot leave this group'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(p_conversation_id,auth.uid(),'system','left the group');
  delete from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid();
end $$;

create or replace function public.chat_messages_page(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then
    (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'senderId',x.sender_id,'senderName',p.full_name,'kind',x.kind,
      'body',case when x.deleted_at is null then x.body else 'This message was deleted' end,'replyTo',x.reply_to,
      'createdAt',x.created_at,'editedAt',x.edited_at,'deletedAt',x.deleted_at,'attachmentPath',case when x.deleted_at is null then x.attachment_path end,
      'attachmentName',x.attachment_name,'attachmentType',x.attachment_type,'forwardedFrom',x.forwarded_from,
      'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',r.emoji,'profileId',r.profile_id)),'[]'::jsonb) from public.chat_reactions r where r.message_id=x.id),
      'pollOptions',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'votes',(select count(*) from public.chat_poll_votes v where v.option_id=o.id),'mine',exists(select 1 from public.chat_poll_votes v where v.option_id=o.id and v.profile_id=auth.uid())) order by o.sort_order),'[]'::jsonb) from public.chat_poll_options o where o.message_id=x.id)
      ) order by x.created_at), '[]'::jsonb)
    from (select * from public.chat_messages where conversation_id=p_conversation_id and created_at >= coalesce((select cleared_at from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid()),'-infinity'::timestamptz) order by created_at desc limit 200) x left join public.profiles p on p.id=x.sender_id)
    else '[]'::jsonb end;
$$;

revoke execute on function public.chat_post_attachment(uuid,text,text,text,bigint,text),public.chat_edit_message(uuid,text),public.chat_delete_message(uuid),public.chat_react(uuid,text),public.chat_forward(uuid,uuid),public.chat_create_poll(uuid,text,text[]),public.chat_vote(uuid),public.chat_rename_group(uuid,text),public.chat_set_group_image(uuid,text),public.chat_leave_group(uuid),public.chat_set_typing(uuid,boolean),public.chat_typing_now(uuid) from public,anon;
grant execute on function public.chat_post_attachment(uuid,text,text,text,bigint,text),public.chat_edit_message(uuid,text),public.chat_delete_message(uuid),public.chat_react(uuid,text),public.chat_forward(uuid,uuid),public.chat_create_poll(uuid,text,text[]),public.chat_vote(uuid),public.chat_rename_group(uuid,text),public.chat_set_group_image(uuid,text),public.chat_leave_group(uuid),public.chat_set_typing(uuid,boolean),public.chat_typing_now(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
