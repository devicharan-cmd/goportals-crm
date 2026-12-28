-- Show shared groups in Manage members, excluding the currently open group.
begin;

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
      'commonGroups',case when p.id=auth.uid() then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title) order by c.title)
        from public.chat_members other join public.chat_members mine on mine.conversation_id=other.conversation_id
        join public.chat_conversations c on c.id=other.conversation_id
        where other.profile_id=p.id and mine.profile_id=auth.uid() and c.kind='group'
          and c.id<>p_conversation_id and public.chat_can_read(c.id)
      ), '[]'::jsonb) end
    ) order by m.is_admin desc,m.joined_at,p.full_name)
    from public.chat_members m join public.profiles p on p.id=m.profile_id
    left join pending on pending.member_id=m.profile_id
    left join public.profiles adder on adder.id=m.added_by where m.conversation_id=p_conversation_id), '[]'::jsonb)
    else null end;
$$;
revoke all on function public.chat_manage_members_view(uuid) from public,anon;
grant execute on function public.chat_manage_members_view(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
