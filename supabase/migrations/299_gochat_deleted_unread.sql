-- Deleted messages remain visible as placeholders and never count as unread.
begin;

create or replace function public.chat_unread_count()
returns bigint language sql stable security definer set search_path=public as $$
  select count(*) from public.chat_members mine
  where mine.profile_id=auth.uid() and public.chat_can_read(mine.conversation_id)
    and exists(select 1 from public.chat_messages m where m.conversation_id=mine.conversation_id
      and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz)));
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
      where m.conversation_id=c.id and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
      order by m.created_at desc,m.id desc limit 1),
    'unread',(select count(*) from public.chat_messages m where m.conversation_id=c.id
      and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))))
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id
  where c.id=p_conversation_id and mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;

notify pgrst, 'reload schema';
commit;
