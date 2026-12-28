begin;

alter table public.chat_members
  add column added_by uuid references public.profiles(id) on delete set null;

-- Existing memberships have no reliable added-by record.
create function public.chat_record_member_adder() returns trigger
language plpgsql set search_path=public as $$
begin
  new.added_by := auth.uid();
  return new;
end $$;
create trigger chat_record_member_adder before insert on public.chat_members
for each row execute function public.chat_record_member_adder();

-- Recover the adder only where the existing notice identifies this membership.
update public.chat_members m set added_by = (
  select n.sender_id from public.chat_messages n
  where n.conversation_id=m.conversation_id and n.group_added_member_id=m.profile_id
    and n.created_at>=m.joined_at and n.sender_id is not null
  order by n.created_at desc,n.id desc limit 1
) where m.added_by is null
  and exists (select 1 from public.chat_conversations c where c.id=m.conversation_id and c.kind='group')
  and exists (select 1 from public.chat_messages n where n.conversation_id=m.conversation_id
    and n.group_added_member_id=m.profile_id and n.created_at>=m.joined_at and n.sender_id is not null);

create function public.chat_manage_members_view(p_conversation_id uuid)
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
      'commonGroups',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title) order by c.title)
        from public.chat_members other join public.chat_members mine on mine.conversation_id=other.conversation_id
        join public.chat_conversations c on c.id=other.conversation_id
        where other.profile_id=p.id and mine.profile_id=auth.uid() and c.kind='group'
          and c.id<>p_conversation_id and public.chat_can_read(c.id)), '[]'::jsonb)
    ) order by m.is_admin desc,m.joined_at,p.full_name)
    from public.chat_members m join public.profiles p on p.id=m.profile_id
    left join pending on pending.member_id=m.profile_id
    left join public.profiles adder on adder.id=m.added_by where m.conversation_id=p_conversation_id), '[]'::jsonb)
    else null end;
$$;

create function public.chat_member_changes(p_conversation_id uuid,p_offset integer default 0)
returns table(id uuid,body text,created_at timestamptz,actor_name text)
language sql stable security definer set search_path=public as $$
  select m.id,m.body,m.created_at,p.full_name from public.chat_messages m
  left join public.profiles p on p.id=m.sender_id
  where m.conversation_id=p_conversation_id and public.chat_can_read(p_conversation_id)
    and public.chat_message_visible(m.id) and m.kind='system'
    and m.created_at >= now() - interval '60 days'
    and (m.body like 'added %' or m.body like 'removed %' or m.body='left the group' or m.body like 'made % an admin')
  order by m.created_at desc,m.id desc limit 50 offset greatest(coalesce(p_offset,0),0);
$$;
revoke all on function public.chat_manage_members_view(uuid),public.chat_member_changes(uuid,integer) from public,anon;
grant execute on function public.chat_manage_members_view(uuid),public.chat_member_changes(uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
