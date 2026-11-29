-- =====================================================================
-- 006_features.sql: файлы, эффекты сообщений, Send Love, живые профили
-- Запускать ПОСЛЕ 001-003. Скрипт можно запускать повторно.
-- =====================================================================

-- 1. Новый тип сообщения «file» (документы)
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c'
      and conname <> 'messages_content_check'
      and pg_get_constraintdef(oid) like '%''circle''%'
  loop
    execute format('alter table public.messages drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.messages
  add constraint messages_type_check
  check (type in ('text', 'image', 'video', 'voice', 'circle', 'sticker', 'file'));

alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages
  add constraint messages_content_check check (
    deleted_at is not null
    or (type = 'text' and body is not null and char_length(btrim(body)) > 0)
    or type = 'sticker'
    or (type in ('image', 'video', 'voice', 'circle', 'file') and media_path is not null)
  );

alter table public.messages drop constraint if exists messages_meta_size;
alter table public.messages
  add constraint messages_meta_size check (pg_column_size(media_meta) < 8192);

-- 2. Эффект сообщения (используется на следующем этапе интерфейса)
alter table public.messages add column if not exists effect text;
alter table public.messages drop constraint if exists messages_effect_check;
alter table public.messages
  add constraint messages_effect_check check (effect is null or effect in ('heart', 'kiss', 'sparkles', 'confetti'));
grant insert (effect) on public.messages to authenticated;

-- 3. Проверка при отправке: добавили тип file и эффект только для текста
create or replace function public.messages_before_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.created_at := now();
  new.edited_at := null;
  new.deleted_at := null;

  if new.reply_to is not null and not exists (
    select 1 from public.messages r
    where r.id = new.reply_to and r.conversation_id = new.conversation_id
  ) then
    raise exception 'reply_to должен указывать на сообщение этого же диалога' using errcode = '23514';
  end if;

  if new.type <> 'text' then
    new.effect := null;
  end if;

  if new.type = 'sticker' then
    if new.sticker_id is null or not exists (
      select 1 from public.stickers s where s.id = new.sticker_id and public.can_see_pack(s.pack_id)
    ) then
      raise exception 'Неизвестный или недоступный стикер' using errcode = '23514';
    end if;
    new.body := null;
    new.media_path := null;
  elsif new.type in ('image', 'video', 'voice', 'circle', 'file') then
    if new.media_path is null
       or new.media_path not like (new.conversation_id::text || '/' || new.sender_id::text || '/%') then
      raise exception 'Файл должен лежать в папке диалога и отправителя' using errcode = '23514';
    end if;
    new.sticker_id := null;
  else
    new.media_path := null;
    new.sticker_id := null;
  end if;

  return new;
end $$;

-- 4. Send Love: события «отправить любовь»
create table if not exists public.love_events (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  kind            text not null check (kind in ('heart', 'kiss', 'love', 'hug', 'sparkle')),
  count           int  not null check (count between 1 and 200),
  created_at      timestamptz not null default now(),
  seen_at         timestamptz
);
create index if not exists love_events_conv_idx on public.love_events (conversation_id, created_at desc);
alter table public.love_events enable row level security;

drop policy if exists love_select on public.love_events;
drop policy if exists love_insert on public.love_events;
drop policy if exists love_update_seen on public.love_events;

create policy love_select on public.love_events for select to authenticated
  using (public.is_member(conversation_id));
create policy love_insert on public.love_events for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_member(conversation_id));
-- отметить «просмотрено» может только получатель, а не отправитель
create policy love_update_seen on public.love_events for update to authenticated
  using (public.is_member(conversation_id) and sender_id <> (select auth.uid()))
  with check (public.is_member(conversation_id) and sender_id <> (select auth.uid()));

revoke all on public.love_events from anon, authenticated;
grant select on public.love_events to authenticated;
grant insert (id, conversation_id, sender_id, kind, count) on public.love_events to authenticated;
grant update (seen_at) on public.love_events to authenticated;

create or replace function public.love_before_insert() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.created_at := now();
  new.seen_at := null;
  return new;
end $$;
drop trigger if exists love_bi on public.love_events;
create trigger love_bi before insert on public.love_events
  for each row execute function public.love_before_insert();

create or replace function public.love_before_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.id := old.id;
  new.conversation_id := old.conversation_id;
  new.sender_id := old.sender_id;
  new.kind := old.kind;
  new.count := old.count;
  new.created_at := old.created_at;
  new.seen_at := coalesce(old.seen_at, now());
  return new;
end $$;
drop trigger if exists love_bu on public.love_events;
create trigger love_bu before update on public.love_events
  for each row execute function public.love_before_update();

-- 5. Realtime: любовь и профили (имя, статус, аватар обновляются сразу)
do $$
declare t text;
begin
  foreach t in array array['love_events', 'profiles'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
