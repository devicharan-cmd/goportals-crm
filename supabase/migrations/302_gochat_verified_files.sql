-- Apply manually after 301. Set the project's global Storage limit to 2 GiB first.
begin;

alter table public.chat_messages drop constraint chat_messages_kind_check;
alter table public.chat_messages add constraint chat_messages_kind_check
  check (kind in ('text','image','video','document','poll','system'));
alter table public.chat_messages drop constraint chat_messages_attachment_size_check;
alter table public.chat_messages add constraint chat_messages_attachment_size_check
  check (attachment_size between 0 and 2147483648);
alter table public.chat_messages add column attachment_thumbnail text
  check (attachment_thumbnail is null or
    (length(attachment_thumbnail)<=65536 and attachment_thumbnail ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'));

update storage.buckets set file_size_limit=2147483648, allowed_mime_types=null
  where id='chat-files';

-- Only the server can register a fingerprint after streaming and verifying the object.
create table public.chat_file_assets (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint not null check (size_bytes between 1 and 2147483648),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  unique(scope,sha256)
);
alter table public.chat_file_assets enable row level security;
revoke all on public.chat_file_assets from public,anon,authenticated;
grant all on public.chat_file_assets to service_role;
create index chat_messages_attachment_path_idx on public.chat_messages(attachment_path)
  where attachment_path is not null;

-- The old posting RPC accepts unverified files. New uploads must use the server verifier.
revoke all on function public.chat_post_attachment(uuid,text,text,text,bigint,text)
  from public,anon,authenticated;

create function public.chat_register_verified_file(
  p_sender uuid,p_conversation uuid,p_message uuid,p_path text,p_name text,
  p_type text,p_size bigint,p_kind text,p_sha256 text,p_thumbnail text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_chat public.chat_conversations%rowtype; v_asset public.chat_file_assets%rowtype;
  v_existing public.chat_messages%rowtype; v_scope text;
begin
  select * into v_chat from public.chat_conversations where id=p_conversation;
  if v_chat.id is null or not exists (
    select 1 from public.chat_members m join public.profiles p on p.id=m.profile_id
    where m.conversation_id=p_conversation and m.profile_id=p_sender and p.status='active'
      and (v_chat.client_id is null or public.chat_can_message_client(v_chat.client_id,p.id))
  ) then raise exception 'Conversation unavailable'; end if;
  if p_path !~ ('^'||p_conversation::text||'/'||p_sender::text||'/[0-9a-f-]{36}$')
    or p_name is null or length(p_name) not between 1 and 255
    or p_name ~ '[[:cntrl:]]' or strpos(p_name,'/')>0 or strpos(p_name,chr(92))>0
    or p_type is null or length(p_type)>150
    or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
    or p_kind not in ('image','video','document') or p_size is null
    or p_size < 1 or p_size > (case p_kind when 'image' then 26214400
      when 'video' then 104857600 else 2147483648 end)
  then raise exception 'Invalid attachment'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_message::text,1));
  select * into v_existing from public.chat_messages where id=p_message;
  if found then
    if v_existing.sender_id<>p_sender or v_existing.conversation_id<>p_conversation
      then raise exception 'Invalid message'; end if;
    return jsonb_build_object('id',p_message,'reused',v_existing.attachment_path is distinct from p_path);
  end if;
  if not exists(select 1 from storage.objects where bucket_id='chat-files' and name=p_path
    and created_at>now()-interval '23 hours' and (metadata->>'size')::bigint=p_size)
    then raise exception 'Upload unavailable'; end if;
  v_scope := case when v_chat.client_id is null then 'staff' else 'client:'||v_chat.client_id::text end;
  -- Serialize reuse and retirement for the same content within the access scope.
  perform pg_advisory_xact_lock(hashtextextended(v_scope||':'||p_sha256,0));
  insert into public.chat_file_assets(scope,sha256,size_bytes,storage_path)
    values(v_scope,p_sha256,p_size,p_path) on conflict(scope,sha256) do nothing;
  select * into strict v_asset from public.chat_file_assets
    where scope=v_scope and sha256=p_sha256 for update;
  if v_asset.size_bytes<>p_size then raise exception 'Fingerprint size mismatch'; end if;
  insert into public.chat_messages(id,conversation_id,sender_id,kind,body,attachment_path,
    attachment_name,attachment_type,attachment_size,attachment_thumbnail)
    values(p_message,p_conversation,p_sender,p_kind,'',v_asset.storage_path,
      p_name,p_type,p_size,case when p_kind='video' then p_thumbnail end);
  update public.chat_conversations set updated_at=now() where id=p_conversation;
  return jsonb_build_object('id',p_message,'reused',v_asset.storage_path<>p_path);
end $$;
revoke all on function public.chat_register_verified_file(uuid,uuid,uuid,text,text,text,bigint,text,text,text)
  from public,anon,authenticated;
grant execute on function public.chat_register_verified_file(uuid,uuid,uuid,text,text,text,bigint,text,text,text)
  to service_role;

-- Retire unreferenced assets under the same lock used by registration.
create function public.chat_prune_file_assets() returns void
language plpgsql security definer set search_path=public as $$
declare a record;
begin
  for a in select x.id,x.scope,x.sha256 from public.chat_file_assets x
    where x.created_at<now()-interval '24 hours'
      and not exists(select 1 from public.chat_messages m where m.attachment_path=x.storage_path)
      and not exists(select 1 from public.chat_conversations c where c.image_path=x.storage_path)
    order by x.created_at limit 500 loop
    if pg_try_advisory_xact_lock(hashtextextended(a.scope||':'||a.sha256,0)) then
      delete from public.chat_file_assets x where x.id=a.id
        and not exists(select 1 from public.chat_messages m where m.attachment_path=x.storage_path)
        and not exists(select 1 from public.chat_conversations c where c.image_path=x.storage_path);
    end if;
  end loop;
end $$;
revoke all on function public.chat_prune_file_assets() from public,anon,authenticated;
grant execute on function public.chat_prune_file_assets() to service_role;
create or replace function public.chat_orphan_files(p_limit integer default 100)
returns table(name text) language sql stable security definer set search_path=public as $$
  select o.name from storage.objects o where o.bucket_id='chat-files'
    and o.created_at<now()-interval '24 hours'
    and not exists(select 1 from public.chat_messages m where m.attachment_path=o.name)
    and not exists(select 1 from public.chat_conversations c where c.image_path=o.name)
    and not exists(select 1 from public.chat_file_assets a where a.storage_path=o.name)
  order by o.created_at limit greatest(1,least(coalesce(p_limit,100),500));
$$;

create or replace function public.chat_forward(p_message_id uuid,p_to uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare s public.chat_messages%rowtype; v_id uuid;
begin
  select * into s from public.chat_messages where id=p_message_id;
  if s.id is null or s.deleted_at is not null or s.kind not in ('text','image','video','document')
    or not public.chat_can_read(s.conversation_id) or not public.chat_can_read(p_to)
    then raise exception 'Forward unavailable'; end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body,attachment_path,
    attachment_name,attachment_type,attachment_size,attachment_thumbnail,forwarded_from)
    values(p_to,auth.uid(),s.kind,s.body,s.attachment_path,s.attachment_name,s.attachment_type,
      s.attachment_size,s.attachment_thumbnail,p_message_id) returning id into v_id;
  update public.chat_conversations set updated_at=now() where id=p_to;
  return v_id;
end $$;

create or replace function public.chat_delete_message(p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.chat_messages
    set deleted_at=now(),body='',attachment_path=null,attachment_name=null,
      attachment_type=null,attachment_size=null,attachment_thumbnail=null
    where id=p_message_id and sender_id=auth.uid() and deleted_at is null and kind<>'system'
      and public.chat_can_read(conversation_id);
  if not found then raise exception 'Message cannot be deleted'; end if;
end $$;

-- Enrich the existing paginated and live message responses.
alter function public.chat_messages_before(uuid,timestamptz,uuid,integer) rename to chat_messages_before_base;
alter function public.chat_message_detail(uuid,uuid) rename to chat_message_detail_base;
create function public.chat_file_message_fields(p_id uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('attachmentSize',case when deleted_at is null then attachment_size end,
    'attachmentThumbnail',case when deleted_at is null then attachment_thumbnail end)
  from public.chat_messages where id=p_id and public.chat_can_read(conversation_id);
$$;
create function public.chat_messages_before(p_conversation_id uuid,p_before_at timestamptz default null,
  p_before_id uuid default null,p_limit integer default 100)
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(x.value || coalesce(public.chat_file_message_fields((x.value->>'id')::uuid),'{}'::jsonb)
    order by x.ordinality),'[]'::jsonb)
  from jsonb_array_elements(public.chat_messages_before_base(p_conversation_id,p_before_at,p_before_id,p_limit))
    with ordinality x(value,ordinality);
$$;
create function public.chat_message_detail(p_conversation_id uuid,p_message_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select public.chat_message_detail_base(p_conversation_id,p_message_id)
    || coalesce(public.chat_file_message_fields(p_message_id),'{}'::jsonb);
$$;
-- Existing base functions still enforce conversation access.
revoke all on function public.chat_messages_before_base(uuid,timestamptz,uuid,integer),
  public.chat_message_detail_base(uuid,uuid),public.chat_file_message_fields(uuid),
  public.chat_messages_before(uuid,timestamptz,uuid,integer),public.chat_message_detail(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.chat_messages_before(uuid,timestamptz,uuid,integer),
  public.chat_message_detail(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
