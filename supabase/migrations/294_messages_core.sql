-- GoChat core tables, indexes, permissions and messaging functions.
begin;

create table public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  audience text not null check (audience in ('staff', 'client')),
  client_id uuid references public.clients(id) on delete cascade,
  title text not null default '',
  image_path text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((audience = 'client') = (client_id is not null))
);

create table public.chat_members (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  is_admin boolean not null default false,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  muted_until timestamptz,
  pinned_at timestamptz,
  cleared_at timestamptz,
  primary key (conversation_id, profile_id)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id),
  kind text not null check (kind in ('text', 'image', 'document', 'poll', 'system')),
  body text not null default '',
  attachment_path text,
  attachment_name text,
  attachment_type text,
  attachment_size bigint check (attachment_size between 0 and 26214400),
  reply_to uuid references public.chat_messages(id) on delete set null,
  forwarded_from uuid references public.chat_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  check (length(body) <= 10000)
);

create table public.chat_reactions (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (length(emoji) between 1 and 16),
  primary key (message_id, profile_id)
);

create table public.chat_poll_options (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  label text not null check (length(label) between 1 and 200),
  sort_order integer not null
);

create table public.chat_poll_votes (
  option_id uuid not null references public.chat_poll_options(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (option_id, profile_id)
);

-- A direct chat is unique for each pair, including concurrent requests.
alter table public.chat_conversations add column direct_key text unique;

create index chat_messages_order_idx on public.chat_messages(conversation_id, created_at desc);
create index chat_members_profile_idx on public.chat_members(profile_id);
create index chat_conversations_client_idx on public.chat_conversations(client_id);

create function public.chat_can_message_client(p_client_id uuid, p_profile_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.clients c join public.profiles p on p.id = p_profile_id
    where c.id = p_client_id and c.status = 'active' and p.status = 'active'
    and (
      (p.role = 'client' and c.owner_id = p.id)
      or p.role in ('super_admin', 'manager')
      or exists (select 1 from public.client_pocs x where x.client_id = c.id and x.profile_id = p.id)
      or exists (select 1 from public.client_handling_team x where x.client_id = c.id and x.profile_id = p.id)
    )
  );
$$;

create function public.chat_can_read(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.chat_members m join public.profiles p on p.id = m.profile_id
    join public.chat_conversations c on c.id = m.conversation_id
    where m.conversation_id = p_conversation_id and m.profile_id = auth.uid() and p.status = 'active'
      and (c.client_id is null or public.chat_can_message_client(c.client_id, p.id))
  );
$$;

create function public.chat_is_admin(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_members m where m.conversation_id = p_conversation_id and m.profile_id = auth.uid() and m.is_admin)
    and public.chat_can_read(p_conversation_id);
$$;

create function public.chat_start_direct(p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; v_other public.profiles%rowtype; v_client uuid; v_id uuid;
begin
  select * into v_me from public.profiles where id = auth.uid() and status = 'active';
  select * into v_other from public.profiles where id = p_other and status = 'active';
  if v_me.id is null or v_other.id is null or v_me.id = v_other.id then raise exception 'Recipient unavailable'; end if;
  if v_me.role = 'client' or v_other.role = 'client' then
    if v_me.role = 'client' and v_other.role = 'client' then raise exception 'Client to client chat is unavailable'; end if;
    select id into v_client from public.clients where owner_id = case when v_me.role = 'client' then v_me.id else v_other.id end and status = 'active';
    if v_client is null or not public.chat_can_message_client(v_client, v_me.id) or not public.chat_can_message_client(v_client, v_other.id) then
      raise exception 'Client chat unavailable';
    end if;
  end if;
  select c.id into v_id from public.chat_conversations c
  where c.kind = 'direct' and exists (select 1 from public.chat_members m where m.conversation_id = c.id and m.profile_id = v_me.id)
    and exists (select 1 from public.chat_members m where m.conversation_id = c.id and m.profile_id = v_other.id)
  limit 1;
  if v_id is not null then return v_id; end if;
  insert into public.chat_conversations(kind, audience, client_id, created_by, direct_key)
    values ('direct', case when v_client is null then 'staff' else 'client' end, v_client, v_me.id,
      least(v_me.id::text,v_other.id::text) || ':' || greatest(v_me.id::text,v_other.id::text))
    on conflict (direct_key) do update set direct_key = excluded.direct_key returning id into v_id;
  insert into public.chat_members(conversation_id, profile_id) values (v_id, v_me.id), (v_id, v_other.id) on conflict do nothing;
  return v_id;
end $$;

create function public.chat_create_group(p_title text, p_client_id uuid, p_member_ids uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me public.profiles%rowtype; v_id uuid; v_member uuid;
begin
  select * into v_me from public.profiles where id = auth.uid() and status = 'active';
  if v_me.id is null or length(trim(p_title)) not between 1 and 100 then raise exception 'Invalid group'; end if;
  if p_client_id is null then
    if v_me.role = 'client' or (v_me.role not in ('super_admin','manager','team_lead') and lower(coalesce(v_me.job_title,'')) not in ('hr','human resources')) then raise exception 'Cannot create staff group'; end if;
  elsif v_me.role not in ('super_admin','manager') and not exists (select 1 from public.client_pocs where client_id = p_client_id and profile_id = v_me.id) then
    raise exception 'Cannot create client group';
  end if;
  if p_client_id is not null and not public.chat_can_message_client(p_client_id, v_me.id) then raise exception 'Client unavailable'; end if;
  foreach v_member in array coalesce(p_member_ids, array[]::uuid[]) loop
    if v_member <> v_me.id and not exists (select 1 from public.profiles where id = v_member and status = 'active' and (p_client_id is null and role <> 'client' or p_client_id is not null and public.chat_can_message_client(p_client_id, v_member))) then
      raise exception 'Member unavailable';
    end if;
  end loop;
  insert into public.chat_conversations(kind,audience,client_id,title,created_by)
    values ('group',case when p_client_id is null then 'staff' else 'client' end,p_client_id,trim(p_title),v_me.id) returning id into v_id;
  insert into public.chat_members(conversation_id,profile_id,is_admin) values(v_id,v_me.id,true);
  insert into public.chat_members(conversation_id,profile_id)
    select v_id, x from unnest(coalesce(p_member_ids,array[]::uuid[])) x where x <> v_me.id on conflict do nothing;
  insert into public.chat_messages(conversation_id,sender_id,kind,body) values(v_id,v_me.id,'system','created the group');
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    select v_id,v_me.id,'system','added ' || p.full_name from public.chat_members m join public.profiles p on p.id=m.profile_id
    where m.conversation_id=v_id and m.profile_id<>v_me.id;
  return v_id;
end $$;

create function public.chat_manage_member(p_conversation_id uuid, p_member_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare v_chat public.chat_conversations%rowtype; v_name text;
begin
  select * into v_chat from public.chat_conversations where id = p_conversation_id and kind = 'group';
  if v_chat.id is null or not public.chat_is_admin(p_conversation_id) then raise exception 'Group admin required'; end if;
  select full_name into v_name from public.profiles where id=p_member_id;
  if p_action = 'add' then
    if not exists (select 1 from public.profiles where id = p_member_id and status = 'active' and (v_chat.audience = 'staff' and role <> 'client' or v_chat.audience = 'client' and public.chat_can_message_client(v_chat.client_id,id))) then raise exception 'Member unavailable'; end if;
    insert into public.chat_members(conversation_id,profile_id) values(p_conversation_id,p_member_id) on conflict do nothing;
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

create function public.chat_delete_group(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.chat_is_admin(p_conversation_id) or not exists (select 1 from public.chat_conversations where id = p_conversation_id and kind = 'group') then raise exception 'Group admin required'; end if;
  delete from public.chat_conversations where id = p_conversation_id;
end $$;

create function public.chat_send(p_conversation_id uuid, p_body text, p_reply_to uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_chat public.chat_conversations%rowtype;
begin
  select * into v_chat from public.chat_conversations where id = p_conversation_id;
  if not public.chat_can_read(p_conversation_id) or length(trim(coalesce(p_body,''))) not between 1 and 10000 then raise exception 'Cannot send message'; end if;
  if v_chat.client_id is not null and not public.chat_can_message_client(v_chat.client_id, auth.uid()) then raise exception 'Client access removed'; end if;
  if p_reply_to is not null and not exists (select 1 from public.chat_messages where id = p_reply_to and conversation_id = p_conversation_id) then raise exception 'Reply unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,reply_to) values(p_conversation_id,auth.uid(),'text',trim(p_body),p_reply_to) returning id into v_id;
  update public.chat_conversations set updated_at = now() where id = p_conversation_id;
  return v_id;
end $$;

create function public.chat_directory()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'role',p.role,'avatar',p.avatar_url,'clientId',c.id) order by p.full_name), '[]'::jsonb)
  from public.profiles p left join public.clients c on c.owner_id = p.id
  where p.status = 'active' and p.id <> auth.uid()
    and exists (select 1 from public.profiles me where me.id = auth.uid() and me.status = 'active')
    and (p.role <> 'client' and (select role from public.profiles where id = auth.uid()) <> 'client'
      or p.role = 'client' and public.chat_can_message_client(c.id,auth.uid())
      or (select role from public.profiles where id = auth.uid()) = 'client' and public.chat_can_message_client((select id from public.clients where owner_id = auth.uid()),p.id));
$$;

create function public.chat_group_directory(p_client_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_message_client(p_client_id,auth.uid())
    and exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role in ('super_admin','manager')
      or exists(select 1 from public.client_pocs x where x.client_id=p_client_id and x.profile_id=p.id)))
  then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'role',p.role,'avatar',p.avatar_url,'clientId',p_client_id) order by p.full_name),'[]'::jsonb)
    from public.profiles p where p.id<>auth.uid() and p.status='active' and public.chat_can_message_client(p_client_id,p.id))
  else '[]'::jsonb end;
$$;

create function public.chat_creatable_clients()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.company_name,'imagePath',c.company_profile_image_path) order by c.company_name),'[]'::jsonb)
  from public.clients c join public.profiles me on me.id=auth.uid() and me.status='active'
  where c.status='active' and me.role<>'client'
    and (me.role in ('super_admin','manager') or exists(select 1 from public.client_pocs x where x.client_id=c.id and x.profile_id=me.id));
$$;

create function public.chat_inbox()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'kind',c.kind,'audience',c.audience,'clientId',c.client_id,'title',c.title,
    'creatorId',c.created_by,'imagePath',c.image_path,'updatedAt',c.updated_at,
    'lastReadAt',mine.last_read_at,'pinnedAt',mine.pinned_at,'mutedUntil',mine.muted_until,
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'avatar',p.avatar_url,'role',p.role,'admin',m.is_admin)), '[]'::jsonb) from public.chat_members m join public.profiles p on p.id=m.profile_id where m.conversation_id=c.id),
    'lastMessage',(select jsonb_build_object('body',msg.body,'kind',msg.kind,'senderId',msg.sender_id,'createdAt',msg.created_at) from public.chat_messages msg where msg.conversation_id=c.id order by msg.created_at desc limit 1),
    'unread',(select count(*) from public.chat_messages msg where msg.conversation_id=c.id and msg.sender_id is distinct from auth.uid() and msg.kind <> 'system' and msg.created_at > coalesce(mine.last_read_at, mine.joined_at))
  ) order by mine.pinned_at desc nulls last,c.updated_at desc), '[]'::jsonb)
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id and mine.profile_id=auth.uid()
  where public.chat_can_read(c.id) and (c.client_id is null or public.chat_can_message_client(c.client_id,auth.uid()));
$$;

create function public.chat_mark_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  update public.chat_members set last_read_at=now() where conversation_id=p_conversation_id and profile_id=auth.uid();
end $$;

create function public.chat_set_preference(p_conversation_id uuid,p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  update public.chat_members set
    pinned_at=case when p_action='pin' then now() when p_action='unpin' then null else pinned_at end,
    muted_until=case when p_action='mute' then now()+interval '8 hours' when p_action='unmute' then null else muted_until end,
    cleared_at=case when p_action='clear' then now() else cleared_at end
  where conversation_id=p_conversation_id and profile_id=auth.uid();
  if p_action not in ('pin','unpin','mute','unmute','clear') then raise exception 'Invalid action'; end if;
end $$;

create function public.chat_messages_page(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.chat_can_read(p_conversation_id) then
    (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'senderId',x.sender_id,'senderName',p.full_name,'kind',x.kind,'body',case when x.deleted_at is null then x.body else 'This message was deleted' end,'replyTo',x.reply_to,'createdAt',x.created_at,'editedAt',x.edited_at,'deletedAt',x.deleted_at) order by x.created_at), '[]'::jsonb)
    from (select * from public.chat_messages where conversation_id=p_conversation_id and created_at >= coalesce((select cleared_at from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid()),'-infinity'::timestamptz) order by created_at desc limit 200) x left join public.profiles p on p.id=x.sender_id)
    else '[]'::jsonb end;
$$;

alter table public.chat_conversations enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;
alter table public.chat_poll_options enable row level security;
alter table public.chat_poll_votes enable row level security;

create policy chat_conversations_read on public.chat_conversations for select to authenticated using (public.chat_can_read(id));
create policy chat_members_read on public.chat_members for select to authenticated using (public.chat_can_read(conversation_id));
create policy chat_messages_read on public.chat_messages for select to authenticated using (public.chat_can_read(conversation_id));
create policy chat_reactions_read on public.chat_reactions for select to authenticated using (public.chat_can_read((select conversation_id from public.chat_messages where id = message_id)));
create policy chat_poll_options_read on public.chat_poll_options for select to authenticated using (public.chat_can_read((select conversation_id from public.chat_messages where id = message_id)));
create policy chat_poll_votes_read on public.chat_poll_votes for select to authenticated using (public.chat_can_read((select m.conversation_id from public.chat_poll_options o join public.chat_messages m on m.id = o.message_id where o.id = option_id)));

revoke all on public.chat_conversations, public.chat_members, public.chat_messages, public.chat_reactions, public.chat_poll_options, public.chat_poll_votes from anon;
grant select on public.chat_conversations, public.chat_members, public.chat_messages, public.chat_reactions, public.chat_poll_options, public.chat_poll_votes to authenticated;
grant execute on function public.chat_can_message_client(uuid,uuid), public.chat_can_read(uuid), public.chat_is_admin(uuid), public.chat_start_direct(uuid), public.chat_create_group(text,uuid,uuid[]), public.chat_manage_member(uuid,uuid,text), public.chat_delete_group(uuid), public.chat_send(uuid,text,uuid) to authenticated;
revoke execute on function public.chat_can_message_client(uuid,uuid), public.chat_can_read(uuid), public.chat_is_admin(uuid), public.chat_start_direct(uuid), public.chat_create_group(text,uuid,uuid[]), public.chat_manage_member(uuid,uuid,text), public.chat_delete_group(uuid), public.chat_send(uuid,text,uuid) from public, anon;
revoke execute on function public.chat_directory(), public.chat_group_directory(uuid), public.chat_creatable_clients(), public.chat_inbox(), public.chat_mark_read(uuid), public.chat_set_preference(uuid,text), public.chat_messages_page(uuid) from public, anon;
grant execute on function public.chat_directory(), public.chat_group_directory(uuid), public.chat_creatable_clients(), public.chat_inbox(), public.chat_mark_read(uuid), public.chat_set_preference(uuid,text), public.chat_messages_page(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
