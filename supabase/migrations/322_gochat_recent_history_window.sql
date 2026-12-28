-- Recent history is limited to 100 messages from the last 14 days.
-- Pinned messages visible to the sender are included when history is shared.
begin;

create function public.chat_recent_history_ids(p_conversation_id uuid, p_before timestamptz, p_count integer)
returns uuid[] language sql stable security definer set search_path=public as $$
  select coalesce(array_agg(id order by created_at desc,id desc),'{}'::uuid[])
  from (select m.id,m.created_at from public.chat_messages m
    where m.conversation_id=p_conversation_id and m.created_at<p_before
      and m.created_at>=p_before-interval '14 days' and m.kind<>'system'
      and m.deleted_at is null and public.chat_message_visible(m.id)
    order by m.created_at desc,m.id desc limit least(coalesce(p_count,100),100)) recent;
$$;
revoke all on function public.chat_recent_history_ids(uuid,timestamptz,integer) from public,anon,authenticated;

create function public.chat_pinned_history_ids(p_conversation_id uuid,p_before timestamptz)
returns uuid[] language sql stable security definer set search_path=public as $$
  select coalesce(array_agg(distinct m.id),'{}'::uuid[]) from public.chat_message_pins p
  join public.chat_messages m on m.id=p.message_id
  where p.conversation_id=p_conversation_id and m.conversation_id=p_conversation_id
    and m.created_at<p_before and m.kind<>'system' and m.deleted_at is null
    and (p.expires_at is null or p.expires_at>now()) and public.chat_message_visible(m.id);
$$;
revoke all on function public.chat_pinned_history_ids(uuid,timestamptz) from public,anon,authenticated;

create or replace function public.chat_add_members(p_conversation_id uuid,p_member_ids uuid[],p_history_count integer default 0)
returns void language plpgsql security definer set search_path=public as $$
declare v_member uuid; v_shared uuid[]; v_name text; v_notice uuid;
begin
  if not public.chat_is_admin(p_conversation_id) or not exists(
    select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
    then raise exception 'Group admin required'; end if;
  if p_history_count is null or p_history_count not in (0,25,50,100)
    or coalesce(cardinality(p_member_ids),0)=0 or array_position(p_member_ids,null) is not null
    then raise exception 'Invalid member selection'; end if;
  perform 1 from public.chat_conversations where id=p_conversation_id for update;
  if exists(select 1 from public.chat_members where conversation_id=p_conversation_id and profile_id=any(p_member_ids))
    then raise exception 'A selected member is already in the group'; end if;
  v_shared := '{}';
  if p_history_count>0 then
    v_shared := public.chat_recent_history_ids(p_conversation_id,now(),p_history_count)
      || public.chat_pinned_history_ids(p_conversation_id,now());
  end if;
  foreach v_member in array (select array_agg(distinct id) from unnest(p_member_ids) id) loop
    perform public.chat_manage_member(p_conversation_id,v_member,'add');
    update public.chat_members set shared_history_ids=v_shared
      where conversation_id=p_conversation_id and profile_id=v_member;
    if p_history_count>0 then
      -- Identify the notice by its member and sender while the conversation is locked.
      select id into v_notice from public.chat_messages where conversation_id=p_conversation_id
        and group_added_member_id=v_member and sender_id=auth.uid() and group_history_shared_at is null
        order by created_at desc,id desc limit 1;
      update public.chat_messages set group_history_shared_at=now() where id=v_notice;
      select full_name into v_name from public.profiles where id=v_member;
      insert into public.chat_messages(conversation_id,sender_id,kind,body)
        values(p_conversation_id,auth.uid(),'system','sent message history to ' || v_name);
    end if;
  end loop;
end $$;

create or replace function public.chat_pending_member_history(p_conversation_id uuid)
returns table(notice_id uuid, available_count bigint)
language sql stable security definer set search_path=public as $$
  select n.id, cardinality(public.chat_recent_history_ids(n.conversation_id,n.created_at,100))::bigint
  from public.chat_messages n join public.chat_members target
    on target.conversation_id=n.conversation_id and target.profile_id=n.group_added_member_id
  where n.conversation_id=p_conversation_id and n.sender_id=auth.uid()
    and n.group_history_shared_at is null and n.created_at>=target.joined_at
    and public.chat_is_admin(p_conversation_id)
    and (cardinality(public.chat_recent_history_ids(n.conversation_id,n.created_at,100))>0
      or cardinality(public.chat_pinned_history_ids(n.conversation_id,n.created_at))>0);
$$;

create or replace function public.chat_share_member_history(p_notice_id uuid,p_count integer)
returns void language plpgsql security definer set search_path=public as $$
declare n public.chat_messages%rowtype; ids uuid[]; v_name text;
begin
  if p_count is not null and p_count not in (25,50,100) then raise exception 'Invalid history count'; end if;
  select * into n from public.chat_messages where id=p_notice_id;
  if n.id is null or n.sender_id is distinct from auth.uid() or n.group_added_member_id is null
    or not public.chat_is_admin(n.conversation_id) then raise exception 'Group admin required'; end if;
  perform 1 from public.chat_conversations where id=n.conversation_id for update;
  select * into n from public.chat_messages where id=p_notice_id for update;
  if n.group_history_shared_at is not null or not exists(select 1 from public.chat_members
    where conversation_id=n.conversation_id and profile_id=n.group_added_member_id and joined_at<=n.created_at)
    then raise exception 'Member history is unavailable'; end if;
  ids := public.chat_recent_history_ids(n.conversation_id,n.created_at,p_count)
    || public.chat_pinned_history_ids(n.conversation_id,n.created_at);
  update public.chat_members set shared_history_ids=(select coalesce(array_agg(distinct x),'{}'::uuid[])
    from unnest(shared_history_ids || ids) x)
    where conversation_id=n.conversation_id and profile_id=n.group_added_member_id;
  update public.chat_messages set group_history_shared_at=now() where id=n.id;
  select full_name into v_name from public.profiles where id=n.group_added_member_id;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(n.conversation_id,auth.uid(),'system','sent message history to ' || v_name);
  perform public.chat_signal(n.conversation_id,'membership',auth.uid());
end $$;
notify pgrst,'reload schema';
commit;
