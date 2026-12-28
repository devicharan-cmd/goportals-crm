-- Give all GoChat group admins equal member-management access.
-- Group creators and promoted admins follow the same permissions.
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
    if v_admin is null or v_admin or p_member_id=auth.uid() then raise exception 'Only members can be removed'; end if;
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


create or replace function public.chat_manage_members_view(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  with pending as materialized (
    select distinct on (n.group_added_member_id) n.group_added_member_id as member_id,h.notice_id,h.available_count
    from public.chat_pending_member_history(p_conversation_id) h
    join public.chat_messages n on n.id=h.notice_id
    order by n.group_added_member_id,n.created_at desc,n.id desc
  )
  select case when public.chat_can_read(p_conversation_id) and exists(
    select 1 from public.chat_conversations where id=p_conversation_id and kind='group') then
    coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.full_name,'avatar',p.avatar_url,'role',p.role,'admin',m.is_admin,
      'joinedAt',m.joined_at,'addedBy',m.added_by,'addedByName',adder.full_name,
      'historyNoticeId',pending.notice_id,'historyAvailable',pending.available_count,
      'commonGroups',case when p.id=auth.uid() then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title) order by c.title)
        from public.chat_members other join public.chat_members mine on mine.conversation_id=other.conversation_id
        join public.chat_conversations c on c.id=other.conversation_id
        where other.profile_id=p.id and mine.profile_id=auth.uid() and c.kind='group'
          and public.chat_can_read(c.id)), '[]'::jsonb) end
    ) order by m.is_admin desc,m.joined_at,p.full_name)
    from public.chat_members m join public.profiles p on p.id=m.profile_id
    left join pending on pending.member_id=m.profile_id
    left join public.profiles adder on adder.id=m.added_by where m.conversation_id=p_conversation_id), '[]'::jsonb)
    else null end;
$$;

notify pgrst,'reload schema';
commit;
