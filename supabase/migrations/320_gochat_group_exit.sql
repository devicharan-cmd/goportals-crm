-- Leaving removes only this member's GoChat access. Membership changes and
-- admin succession are serialized on the conversation row.
begin;

create or replace function public.chat_leave_group(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_next uuid;
begin
  perform 1 from public.chat_conversations where id=p_conversation_id and kind='group' for update;
  if not found or not public.chat_can_read(p_conversation_id) then
    raise exception 'Group unavailable';
  end if;
  delete from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid();
  if not exists(select 1 from public.chat_members where conversation_id=p_conversation_id and is_admin) then
    select profile_id into v_next from public.chat_members where conversation_id=p_conversation_id
      order by joined_at, profile_id limit 1;
    if v_next is not null then
      update public.chat_members set is_admin=true where conversation_id=p_conversation_id and profile_id=v_next;
    end if;
  end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(p_conversation_id,auth.uid(),'system','left the group');
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
end $$;

create or replace function public.chat_manage_member(p_conversation_id uuid, p_member_id uuid, p_action text)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat public.chat_conversations%rowtype; v_name text; v_admin boolean;
begin
  select * into v_chat from public.chat_conversations where id=p_conversation_id and kind='group' for update;
  if v_chat.id is null or not public.chat_is_admin(p_conversation_id) then raise exception 'Group admin required'; end if;
  select full_name into v_name from public.profiles where id=p_member_id;
  if v_name is null then raise exception 'Member unavailable'; end if;
  select is_admin into v_admin from public.chat_members where conversation_id=p_conversation_id and profile_id=p_member_id;
  if p_action='add' then
    if not exists(select 1 from public.profiles where id=p_member_id and status='active' and
      (v_chat.audience='staff' and role<>'client' or v_chat.audience='client' and public.chat_can_message_client(v_chat.client_id,id)))
      then raise exception 'Member unavailable'; end if;
    insert into public.chat_members(conversation_id,profile_id,history_from) values(p_conversation_id,p_member_id,now()) on conflict do nothing;
    if not found then return; end if;
  elsif p_action='remove' then
    if v_admin is null or v_admin or p_member_id=auth.uid() then raise exception 'Only members can be removed'; end if;
    delete from public.chat_members where conversation_id=p_conversation_id and profile_id=p_member_id;
  elsif p_action in ('promote','demote') then
    if exists(select 1 from public.chat_members where conversation_id=p_conversation_id and profile_id=v_chat.created_by and is_admin)
      and auth.uid()<>v_chat.created_by then raise exception 'Only the creator changes admins'; end if;
    if p_member_id=v_chat.created_by and p_action='demote' then raise exception 'Creator remains admin'; end if;
    if v_admin is null or p_member_id=auth.uid() then raise exception 'Member unavailable'; end if;
    update public.chat_members set is_admin=(p_action='promote') where conversation_id=p_conversation_id and profile_id=p_member_id;
  else raise exception 'Invalid action';
  end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(p_conversation_id,auth.uid(),'system',
      case p_action when 'add' then 'added ' || v_name when 'remove' then 'removed ' || v_name
        when 'promote' then 'made ' || v_name || ' an admin' else 'removed ' || v_name || ' as admin' end);
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
end $$;

-- Global deletion is no longer a group action.
revoke execute on function public.chat_delete_group(uuid) from authenticated, public, anon;
revoke all on function public.chat_leave_group(uuid), public.chat_manage_member(uuid,uuid,text) from public,anon;
grant execute on function public.chat_leave_group(uuid), public.chat_manage_member(uuid,uuid,text) to authenticated;
create or replace function public.chat_inbox_item(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'id',c.id,'kind',c.kind,'audience',c.audience,'clientId',c.client_id,'title',c.title,
    'creatorId',c.created_by,'imagePath',c.image_path,'updatedAt',c.updated_at,
    'lastReadAt',mine.last_read_at,'pinnedAt',mine.pinned_at,'mutedUntil',mine.muted_until,
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,
      'avatar',p.avatar_url,'role',p.role,'admin',m.is_admin)), '[]'::jsonb)
      from public.chat_members m join public.profiles p on p.id=m.profile_id where m.conversation_id=c.id),
    'lastMessage',(select jsonb_build_object('body',case when m.deleted_at is null then m.body else 'This message was deleted' end,
      'kind',m.kind,'senderId',m.sender_id,'senderName',(select full_name from public.profiles where id=m.sender_id),'createdAt',m.created_at,'deletedAt',m.deleted_at) from public.chat_messages m
      where m.conversation_id=c.id and public.chat_message_visible(m.id) and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
      order by m.created_at desc,m.id desc limit 1),
    'unread',(select count(*) from public.chat_messages m where m.conversation_id=c.id
      and public.chat_message_visible(m.id) and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))))
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id
  where c.id=p_conversation_id and mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;


commit;
