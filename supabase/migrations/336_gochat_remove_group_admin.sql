-- Allow a group admin to remove another member, including another admin.
-- The caller cannot remove themselves through this action.
begin;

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
    if v_admin is null or p_member_id=auth.uid() then raise exception 'Member unavailable'; end if;
    delete from public.chat_members where conversation_id=p_conversation_id and profile_id=p_member_id;
  elsif p_action in ('promote','demote') then
    if v_admin is null or p_member_id=auth.uid() then raise exception 'Member unavailable'; end if;
    update public.chat_members set is_admin=(p_action='promote') where conversation_id=p_conversation_id and profile_id=p_member_id;
  else raise exception 'Invalid action';
  end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,group_added_member_id)
    values(p_conversation_id,auth.uid(),'system',
      case p_action when 'add' then 'added ' || v_name when 'remove' then 'removed ' || v_name
        when 'promote' then 'made ' || v_name || ' an admin' else 'removed ' || v_name || ' as admin' end, case when p_action='add' then p_member_id else null end);
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
end $$;

revoke all on function public.chat_manage_member(uuid,uuid,text) from public,anon;
grant execute on function public.chat_manage_member(uuid,uuid,text) to authenticated;
commit;
