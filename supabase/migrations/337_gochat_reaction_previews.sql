begin;

-- Existing reactions have no reliable timestamp. Only new changes produce inbox previews.
alter table public.chat_reactions add column updated_at timestamptz;
alter table public.chat_reactions alter column updated_at set default now();
create function public.chat_stamp_reaction() returns trigger language plpgsql set search_path=public as $$
begin
  new.updated_at:=clock_timestamp();
  return new;
end $$;
create trigger chat_stamp_reaction before insert or update on public.chat_reactions
for each row execute function public.chat_stamp_reaction();
revoke all on function public.chat_stamp_reaction() from public,anon,authenticated;
create index chat_reactions_updated_at_idx on public.chat_reactions(updated_at desc) where updated_at is not null;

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
    'reactionPreview',(select jsonb_build_object('emoji',r.emoji,'actorId',r.profile_id,
      'actorName',p.full_name,'body',m.body,'attachmentName',m.attachment_name,'kind',m.kind,'createdAt',r.updated_at)
      from public.chat_reactions r join public.chat_messages m on m.id=r.message_id
      join public.profiles p on p.id=r.profile_id
      where m.conversation_id=c.id and m.deleted_at is null and public.chat_message_visible(m.id)
        and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
        and (r.profile_id=auth.uid() or m.sender_id=auth.uid())
        and r.updated_at is not null
        and r.updated_at>coalesce((select max(last.created_at) from public.chat_messages last
          where last.conversation_id=c.id and public.chat_message_visible(last.id)), '-infinity'::timestamptz)
      order by r.updated_at desc,r.message_id desc limit 1),
    'unread',(select count(*) from public.chat_messages m where m.conversation_id=c.id
      and public.chat_message_visible(m.id) and m.sender_id is distinct from auth.uid() and m.kind<>'system' and m.deleted_at is null
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))))
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id
  where c.id=p_conversation_id and mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;

commit;

