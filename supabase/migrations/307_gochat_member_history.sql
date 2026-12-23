-- GoChat member selection and explicitly shared recent history.
-- Apply manually after migration 306. Existing memberships retain their history.
begin;

alter table public.chat_members
  add column history_from timestamptz,
  add column shared_history_ids uuid[] not null default '{}';

-- New members see messages from their join time and any explicitly shared IDs.
-- Cleared history remains cleared even when a message was shared.
create function public.chat_message_visible(p_message_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.chat_messages m
    join public.chat_members mine on mine.conversation_id=m.conversation_id and mine.profile_id=auth.uid()
    where m.id=p_message_id and public.chat_can_read(m.conversation_id)
      and (mine.cleared_at is null or m.created_at>=mine.cleared_at)
      and (mine.history_from is null or m.created_at>=mine.history_from or m.id=any(mine.shared_history_ids))
  );
$$;
revoke all on function public.chat_message_visible(uuid) from public,anon;
grant execute on function public.chat_message_visible(uuid) to authenticated;

drop policy chat_messages_read on public.chat_messages;
create policy chat_messages_read on public.chat_messages for select to authenticated
  using (public.chat_message_visible(id));

create or replace function public.chat_manage_member(p_conversation_id uuid, p_member_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare v_chat public.chat_conversations%rowtype; v_name text;
begin
  select * into v_chat from public.chat_conversations where id = p_conversation_id and kind = 'group';
  if v_chat.id is null or not public.chat_is_admin(p_conversation_id) then raise exception 'Group admin required'; end if;
  select full_name into v_name from public.profiles where id=p_member_id;
  if p_action = 'add' then
    if not exists (select 1 from public.profiles where id = p_member_id and status = 'active' and (v_chat.audience = 'staff' and role <> 'client' or v_chat.audience = 'client' and public.chat_can_message_client(v_chat.client_id,id))) then raise exception 'Member unavailable'; end if;
    insert into public.chat_members(conversation_id,profile_id,history_from) values(p_conversation_id,p_member_id,now()) on conflict do nothing;
    if not found then return; end if;
  elsif p_action = 'remove' then
    if p_member_id = v_chat.created_by then raise exception 'Creator cannot be removed'; end if;
    delete from public.chat_members where conversation_id = p_conversation_id and profile_id = p_member_id;
  elsif p_action in ('promote','demote') then
    if auth.uid() <> v_chat.created_by then raise exception 'Only the creator changes admins'; end if;
    if p_member_id = v_chat.created_by then raise exception 'Creator remains admin'; end if;
    update public.chat_members set is_admin = (p_action = 'promote') where conversation_id = p_conversation_id and profile_id = p_member_id;
  else raise exception 'Invalid action'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(p_conversation_id,auth.uid(),'system',p_action || ' ' || coalesce(v_name,'member'));
end $$;

-- Add the selection atomically. The existing member function enforces admin
-- access and audience eligibility for each person. No history is shared by default.
create function public.chat_add_members(p_conversation_id uuid,p_member_ids uuid[],p_history_count integer default 0)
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
    update public.chat_members set shared_history_ids=v_shared
      where conversation_id=p_conversation_id and profile_id=v_member;
  end loop;
end $$;
revoke all on function public.chat_add_members(uuid,uuid[],integer) from public,anon;
grant execute on function public.chat_add_members(uuid,uuid[],integer) to authenticated;

-- Apply the same visibility rule to paginated, live, pinned and inbox reads.
create or replace function public.chat_messages_before_base(p_conversation_id uuid,p_before_at timestamptz default null,
  p_before_id uuid default null,p_limit integer default 100)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then
    (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'senderId',x.sender_id,'senderName',p.full_name,'kind',x.kind,
      'body',case when x.deleted_at is null then x.body else 'This message was deleted' end,'replyTo',x.reply_to,
      'createdAt',x.created_at,'editedAt',x.edited_at,'deletedAt',x.deleted_at,
      'attachmentPath',case when x.deleted_at is null then x.attachment_path end,
      'attachmentName',x.attachment_name,'attachmentType',x.attachment_type,'forwardedFrom',x.forwarded_from,
      'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',r.emoji,'profileId',r.profile_id)),'[]'::jsonb)
        from public.chat_reactions r where r.message_id=x.id),
      'pollOptions',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,
        'votes',(select count(*) from public.chat_poll_votes v where v.option_id=o.id),
        'mine',exists(select 1 from public.chat_poll_votes v where v.option_id=o.id and v.profile_id=auth.uid()))
        order by o.sort_order),'[]'::jsonb) from public.chat_poll_options o where o.message_id=x.id)
      ) order by x.created_at,x.id),'[]'::jsonb)
     from (select * from public.chat_messages where conversation_id=p_conversation_id
       and public.chat_message_visible(id)
       and created_at>=coalesce((select cleared_at from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid()),'-infinity'::timestamptz)
       and (p_before_at is null or (created_at,id)<(p_before_at,p_before_id))
       order by created_at desc,id desc limit greatest(1,least(coalesce(p_limit,100),200))) x
     left join public.profiles p on p.id=x.sender_id)
    else '[]'::jsonb end;
$$;

create or replace function public.chat_message_detail(p_conversation_id uuid,p_message_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_message_visible(p_message_id) then
    public.chat_message_detail_base(p_conversation_id,p_message_id)
      || coalesce(public.chat_file_message_fields(p_message_id),'{}'::jsonb)
    else null end;
$$;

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
      'kind',m.kind,'senderId',m.sender_id,'createdAt',m.created_at,'deletedAt',m.deleted_at) from public.chat_messages m
      where m.conversation_id=c.id and public.chat_message_visible(m.id) and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
      order by m.created_at desc,m.id desc limit 1),
    'unread',(select count(*) from public.chat_messages m where m.conversation_id=c.id
      and public.chat_message_visible(m.id) and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))))
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id
  where c.id=p_conversation_id and mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;

create or replace function public.chat_pinned_messages(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then coalesce((
    select jsonb_agg(jsonb_build_object('message',public.chat_message_detail(p_conversation_id,p.message_id),
      'pinnedAt',p.pinned_at,'expiresAt',p.expires_at) order by p.pinned_at desc,p.message_id desc)
    from public.chat_message_pins p join public.chat_messages m on m.id=p.message_id
    join public.chat_members mine on mine.conversation_id=p.conversation_id and mine.profile_id=auth.uid()
    where p.conversation_id=p_conversation_id and public.chat_message_visible(m.id) and m.deleted_at is null
      and m.created_at>=coalesce(mine.cleared_at,'-infinity'::timestamptz)
      and (p.expires_at is null or p.expires_at>now())
  ),'[]'::jsonb) else '[]'::jsonb end;
$$;

-- Prevent acting on hidden messages through direct RPC calls.
create or replace function public.chat_forward(p_message_id uuid,p_to uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare s public.chat_messages%rowtype; v_id uuid;
begin
  select * into s from public.chat_messages where id=p_message_id;
  if s.id is null or s.deleted_at is not null or s.kind not in ('text','image','video','document')
    or not public.chat_message_visible(s.id) or not public.chat_can_read(p_to)
    then raise exception 'Forward unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,attachment_path,
    attachment_name,attachment_type,attachment_size,attachment_thumbnail,attachment_page_count,forwarded_from)
    values(p_to,auth.uid(),s.kind,s.body,s.attachment_path,s.attachment_name,s.attachment_type,
      s.attachment_size,s.attachment_thumbnail,s.attachment_page_count,p_message_id) returning id into v_id;
  update public.chat_conversations set updated_at=now() where id=p_to;
  return v_id;
end $$;

create or replace function public.chat_react(p_message_id uuid,p_emoji text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from public.chat_messages where id=p_message_id and deleted_at is null and public.chat_message_visible(id)) then raise exception 'Message unavailable'; end if;
  if p_emoji is null or p_emoji='' then delete from public.chat_reactions where message_id=p_message_id and profile_id=auth.uid();
  elsif length(p_emoji) between 1 and 16 then
    insert into public.chat_reactions(message_id,profile_id,emoji) values(p_message_id,auth.uid(),p_emoji)
    on conflict(message_id,profile_id) do update set emoji=excluded.emoji;
  else raise exception 'Invalid reaction'; end if;
end $$;

create or replace function public.chat_vote(p_option_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_message uuid; v_multiple boolean; v_ends timestamptz;
begin
  select o.message_id into v_message from public.chat_poll_options o
    join public.chat_messages m on m.id=o.message_id
    where o.id=p_option_id and m.deleted_at is null and public.chat_message_visible(m.id);
  if v_message is null then raise exception 'Poll unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_message::text,0));
  select multiple_answers,ends_at into v_multiple,v_ends from public.chat_poll_settings where message_id=v_message;
  if v_ends is not null and v_ends <= now() then raise exception 'Poll has ended'; end if;
  if exists(select 1 from public.chat_poll_votes where option_id=p_option_id and profile_id=auth.uid()) then
    delete from public.chat_poll_votes where option_id=p_option_id and profile_id=auth.uid();
  else
    if v_multiple is false then
      delete from public.chat_poll_votes v using public.chat_poll_options o
        where v.option_id=o.id and o.message_id=v_message and v.profile_id=auth.uid();
    end if;
    insert into public.chat_poll_votes(option_id,profile_id) values(p_option_id,auth.uid());
  end if;
end $$;

create or replace function public.chat_send_message(p_conversation_id uuid,p_body text,p_reply_to uuid,p_message_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_existing public.chat_messages%rowtype;
begin
  if p_message_id is null or not public.chat_can_read(p_conversation_id)
    or length(trim(coalesce(p_body,''))) not between 1 and 10000 then raise exception 'Cannot send message'; end if;
  if p_reply_to is not null and not exists(
    select 1 from public.chat_messages src where src.id=p_reply_to and public.chat_message_visible(src.id) and (
      src.conversation_id=p_conversation_id or (
        src.deleted_at is null and src.kind<>'system' and src.sender_id<>auth.uid()
        and public.chat_can_read(src.conversation_id)
        and exists(select 1 from public.chat_conversations g where g.id=src.conversation_id and g.kind='group')
        and exists(select 1 from public.chat_members gm where gm.conversation_id=src.conversation_id and gm.profile_id=src.sender_id)
        and exists(select 1 from public.chat_conversations d where d.id=p_conversation_id and d.kind='direct')
        and exists(select 1 from public.chat_members dm where dm.conversation_id=p_conversation_id and dm.profile_id=src.sender_id)
      )
    )
  ) then raise exception 'Reply unavailable'; end if;
  insert into public.chat_messages(id,conversation_id,sender_id,kind,body,reply_to)
    values(p_message_id,p_conversation_id,auth.uid(),'text',trim(p_body),p_reply_to)
    on conflict(id) do nothing;
  if not found then
    select * into v_existing from public.chat_messages where id=p_message_id;
    if v_existing.sender_id is distinct from auth.uid() or v_existing.conversation_id<>p_conversation_id
      or v_existing.kind<>'text' or v_existing.body<>trim(p_body) or v_existing.reply_to is distinct from p_reply_to then
      raise exception 'Message ID unavailable';
    end if;
  end if;
  return p_message_id;
end $$;

create or replace function public.chat_private_reply_context(p_conversation_id uuid,p_message_ids uuid[])
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'messageId',dest.id,
    'label',coalesce(p.full_name,'Unknown sender') || ' · ' || g.title,
    'text',case when src.deleted_at is not null then 'This message was deleted'
      when src.body<>'' then src.body
      when src.kind='image' then 'Photo'
      else coalesce(src.attachment_name,'Document') end
  )),'[]'::jsonb)
  from public.chat_messages dest
  join public.chat_messages src on src.id=dest.reply_to
  join public.chat_conversations g on g.id=src.conversation_id and g.kind='group'
  join public.chat_conversations d on d.id=dest.conversation_id and d.kind='direct'
  left join public.profiles p on p.id=src.sender_id
  where dest.conversation_id=p_conversation_id and dest.id=any(p_message_ids)
    and dest.deleted_at is null and src.sender_id<>dest.sender_id
    and public.chat_can_read(p_conversation_id) and public.chat_message_visible(src.id)
    and exists(select 1 from public.chat_members gm where gm.conversation_id=g.id and gm.profile_id=src.sender_id)
    and exists(select 1 from public.chat_members dm where dm.conversation_id=d.id and dm.profile_id=src.sender_id)
    and exists(select 1 from public.chat_members dm where dm.conversation_id=d.id and dm.profile_id=dest.sender_id);
$$;

notify pgrst,'reload schema';
commit;

