-- Link add-member notices to the actual member and allow an admin to share history later.
begin;
alter table public.chat_messages add column group_added_member_id uuid references public.profiles(id),
  add column group_history_shared_at timestamptz;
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
  insert into public.chat_messages(conversation_id,sender_id,kind,body,group_added_member_id)
    values(p_conversation_id,auth.uid(),'system',
      case p_action when 'add' then 'added ' || v_name when 'remove' then 'removed ' || v_name
        when 'promote' then 'made ' || v_name || ' an admin' else 'removed ' || v_name || ' as admin' end, case when p_action='add' then p_member_id else null end);
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
end $$;


create or replace function public.chat_pending_member_history(p_conversation_id uuid)
returns table(notice_id uuid, available_count bigint)
language sql stable security definer set search_path=public as $$
  select n.id, (select count(*) from public.chat_messages m
    where m.conversation_id=n.conversation_id and m.created_at<n.created_at
      and m.kind<>'system' and m.deleted_at is null and public.chat_message_visible(m.id))
  from public.chat_messages n join public.chat_members target
    on target.conversation_id=n.conversation_id and target.profile_id=n.group_added_member_id
  where n.conversation_id=p_conversation_id and n.sender_id=auth.uid()
    and n.group_history_shared_at is null and n.created_at>=target.joined_at
    and public.chat_is_admin(p_conversation_id)
    and exists(select 1 from public.chat_messages m where m.conversation_id=n.conversation_id
      and m.created_at<n.created_at and m.kind<>'system' and m.deleted_at is null and public.chat_message_visible(m.id));
$$;
create or replace function public.chat_share_member_history(p_notice_id uuid,p_count integer)
returns void language plpgsql security definer set search_path=public as $$
declare n public.chat_messages%rowtype; ids uuid[];
begin
  if p_count is not null and p_count not in (25,50) then raise exception 'Invalid history count'; end if;
  select * into n from public.chat_messages where id=p_notice_id;
  if n.id is null or n.sender_id is distinct from auth.uid() or n.group_added_member_id is null
    or not public.chat_is_admin(n.conversation_id) then raise exception 'Group admin required'; end if;
  perform 1 from public.chat_conversations where id=n.conversation_id for update;
  select * into n from public.chat_messages where id=p_notice_id for update;
  if n.group_history_shared_at is not null or not exists(select 1 from public.chat_members
    where conversation_id=n.conversation_id and profile_id=n.group_added_member_id and joined_at<=n.created_at)
    then raise exception 'Member history is unavailable'; end if;
  select coalesce(array_agg(id),'{}'::uuid[]) into ids from (
    select id from public.chat_messages where conversation_id=n.conversation_id and created_at<n.created_at
      and kind<>'system' and deleted_at is null and public.chat_message_visible(id)
    order by created_at desc,id desc limit p_count
  ) recent;
  select coalesce(array_agg(distinct id),'{}'::uuid[]) into ids from (
    select unnest(ids) id union all
    select p.message_id from public.chat_message_pins p join public.chat_messages m on m.id=p.message_id
    where p.conversation_id=n.conversation_id and m.created_at<n.created_at and m.deleted_at is null
      and public.chat_message_visible(m.id) and (p.expires_at is null or p.expires_at>now())
  ) shared;
  update public.chat_members set shared_history_ids=(select array_agg(distinct x)
    from unnest(shared_history_ids || ids) x)
    where conversation_id=n.conversation_id and profile_id=n.group_added_member_id;
  update public.chat_messages set group_history_shared_at=now() where id=n.id;
  perform public.chat_signal(n.conversation_id,'membership',auth.uid());
end $$;
revoke all on function public.chat_pending_member_history(uuid),public.chat_share_member_history(uuid,integer) from public,anon;
grant execute on function public.chat_pending_member_history(uuid),public.chat_share_member_history(uuid,integer) to authenticated;
create or replace function public.chat_add_members(p_conversation_id uuid,p_member_ids uuid[],p_history_count integer default 0)
returns void language plpgsql security definer set search_path=public as $$
declare v_member uuid; v_shared uuid[];
begin
  if not public.chat_is_admin(p_conversation_id)
    or not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
    then raise exception 'Group admin required'; end if;
  if p_history_count is null or p_history_count not in (0,25,40)
    or coalesce(cardinality(p_member_ids),0)=0 or array_position(p_member_ids,null) is not null
    then raise exception 'Invalid member selection'; end if;
  perform 1 from public.chat_conversations where id=p_conversation_id for update;
  if exists(select 1 from public.chat_members where conversation_id=p_conversation_id and profile_id=any(p_member_ids))
    then raise exception 'A selected member is already in the group'; end if;
  if p_history_count>0 then
    select coalesce(array_agg(id),'{}'::uuid[]) into v_shared from (
      select id from public.chat_messages where conversation_id=p_conversation_id and kind<>'system'
        and public.chat_message_visible(id)
      order by created_at desc,id desc limit p_history_count
    ) recent;
    select coalesce(array_agg(distinct id),'{}'::uuid[]) into v_shared from (
      select unnest(v_shared) as id union all
      select p.message_id from public.chat_message_pins p join public.chat_messages m on m.id=p.message_id
      where p.conversation_id=p_conversation_id and m.deleted_at is null and public.chat_message_visible(m.id)
        and (p.expires_at is null or p.expires_at>now())
    ) shared;
  else
    v_shared := '{}';
  end if;
  foreach v_member in array (select array_agg(distinct id) from unnest(p_member_ids) id) loop
    perform public.chat_manage_member(p_conversation_id,v_member,'add');
    if p_history_count>0 then
      update public.chat_messages set group_history_shared_at=now()
      where conversation_id=p_conversation_id and group_added_member_id=v_member and created_at=now();
    end if;
    update public.chat_members set shared_history_ids=v_shared
      where conversation_id=p_conversation_id and profile_id=v_member;
  end loop;
end $$;

commit;
