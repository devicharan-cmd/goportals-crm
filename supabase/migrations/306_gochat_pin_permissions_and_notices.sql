-- Adds group settings permissions and publishes live pin/unpin notices in GoChat.
begin;

alter table public.chat_conversations
  add column allow_member_group_settings boolean not null default true;

create function public.chat_group_settings_permission(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select c.allow_member_group_settings from public.chat_conversations c
  where c.id=p_conversation_id and c.kind='group' and public.chat_can_read(c.id);
$$;

create function public.chat_set_group_settings_permission(p_conversation_id uuid,p_allowed boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_allowed is null or not public.chat_can_read(p_conversation_id)
    or not exists(select 1 from public.chat_conversations c
      join public.chat_members m on m.conversation_id=c.id
      where c.id=p_conversation_id and c.kind='group' and m.profile_id=auth.uid() and m.is_admin)
    then raise exception 'Only group admins can change group settings permissions'; end if;
  update public.chat_conversations set allow_member_group_settings=p_allowed where id=p_conversation_id;
  perform public.chat_signal(p_conversation_id,'conversation',auth.uid());
end $$;


create function public.chat_can_edit_group_settings(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.chat_conversations c
    where c.id=p_conversation_id and c.kind='group' and public.chat_can_read(c.id)
      and (public.chat_is_admin(c.id) or c.allow_member_group_settings));
$$;

create or replace function public.chat_rename_group(p_conversation_id uuid,p_title text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_can_edit_group_settings(p_conversation_id)
    or length(trim(coalesce(p_title,''))) not between 1 and 100
    then raise exception 'Group settings unavailable'; end if;
  update public.chat_conversations set title=trim(p_title) where id=p_conversation_id and kind='group';
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(p_conversation_id,auth.uid(),'system','changed the group name');
end $$;

create or replace function public.chat_set_group_image(p_conversation_id uuid,p_path text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_can_edit_group_settings(p_conversation_id) then raise exception 'Group settings unavailable'; end if;
  if p_path is not null and (p_path !~ ('^' || p_conversation_id::text || '/' || auth.uid()::text || '/[0-9a-f-]{36}$')
    or not exists(select 1 from storage.objects where bucket_id='chat-files' and name=p_path
      and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp','image/gif')))
    then raise exception 'Image unavailable'; end if;
  update public.chat_conversations set image_path=p_path where id=p_conversation_id;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(p_conversation_id,auth.uid(),'system','changed the group image');
end $$;

create or replace function public.chat_set_message_pin(p_message_id uuid,p_duration text)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat uuid; v_kind text; v_deleted timestamptz; v_expiry timestamptz; v_notice uuid;
begin
  select conversation_id,kind,deleted_at into v_chat,v_kind,v_deleted
    from public.chat_messages where id=p_message_id;
  if v_chat is null or not public.chat_can_read(v_chat) or v_deleted is not null or v_kind='system'
    or public.chat_message_detail(v_chat,p_message_id) is null
    then raise exception 'Message unavailable'; end if;
  perform 1 from public.chat_conversations where id=v_chat for update;
  if exists(select 1 from public.chat_conversations c where c.id=v_chat and c.kind='group'
    and not c.allow_member_group_settings) and not exists(select 1 from public.chat_members
      where conversation_id=v_chat and profile_id=auth.uid() and is_admin)
    then raise exception 'Only group admins can pin or unpin messages'; end if;
  if p_duration='unpin' then
    delete from public.chat_message_pins where message_id=p_message_id;
    if not found then return; end if;
  else
    if p_duration is null or p_duration not in ('24h','7d','always')
      then raise exception 'Invalid pin duration'; end if;
    v_expiry:=case p_duration when '24h' then now()+interval '24 hours'
      when '7d' then now()+interval '7 days' else null end;
    delete from public.chat_message_pins where conversation_id=v_chat and expires_at<=now();
    insert into public.chat_message_pins(message_id,conversation_id,pinned_by,pinned_at,expires_at)
      values(p_message_id,v_chat,auth.uid(),now(),v_expiry)
      on conflict(message_id) do update set pinned_by=excluded.pinned_by,
        pinned_at=excluded.pinned_at,expires_at=excluded.expires_at;
    delete from public.chat_message_pins where message_id in (
      select message_id from public.chat_message_pins where conversation_id=v_chat
      order by pinned_at desc,message_id desc offset 4);
  end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(v_chat,auth.uid(),'system',case when p_duration='unpin' then 'unpinned a message' else 'pinned a message' end)
    returning id into v_notice;
  -- The insert trigger updates activity time. Publish the notice ID last so
  -- recipients can fetch the new message immediately.
  perform public.chat_signal(v_chat,'message',auth.uid(),null,null,v_notice);
end $$;

revoke all on function public.chat_can_edit_group_settings(uuid) from public,anon,authenticated;
revoke all on function public.chat_group_settings_permission(uuid),
  public.chat_set_group_settings_permission(uuid,boolean) from public,anon;
grant execute on function public.chat_group_settings_permission(uuid),
  public.chat_set_group_settings_permission(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
