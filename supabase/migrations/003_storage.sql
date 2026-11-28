-- =====================================================================
-- 003_storage.sql: приватные хранилища файлов и правила доступа к ним
-- Запускать ПОСЛЕ 002_security.sql. Скрипт можно запускать повторно.
-- Пути файлов:
--   chat-media: <id диалога>/<id отправителя>/<имя файла>
--   stickers:   <id владельца>/<id набора>/<имя файла>
--   avatars:    <id владельца>/<имя файла>
-- =====================================================================

-- Все три хранилища ПРИВАТНЫЕ: файл не открыть по прямой ссылке без временной подписи.
-- Типы файлов пока не ограничиваем (ограничим после тестов на телефонах).
insert into storage.buckets (id, name, public, file_size_limit) values
  ('chat-media', 'chat-media', false, 52428800),
  ('stickers',   'stickers',   false, 2097152),
  ('avatars',    'avatars',    false, 5242880)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'duo\_%'
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;

-- chat-media: читать и загружать могут только участники диалога, из первой папки пути
-- загружать можно только в «свою» вторую папку (с собственным id)
create policy duo_chat_media_select on storage.objects for select to authenticated
  using (bucket_id = 'chat-media'
         and public.is_member(public.try_uuid((storage.foldername(name))[1])));

create policy duo_chat_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media'
              and public.is_member(public.try_uuid((storage.foldername(name))[1]))
              and (storage.foldername(name))[2] = (select auth.uid())::text);

create policy duo_chat_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media'
         and public.is_member(public.try_uuid((storage.foldername(name))[1]))
         and (storage.foldername(name))[2] = (select auth.uid())::text);

-- stickers: видны своему кругу, загружать и удалять может только владелец
create policy duo_stickers_select on storage.objects for select to authenticated
  using (bucket_id = 'stickers'
         and public.shares_conversation(public.try_uuid((storage.foldername(name))[1])));

create policy duo_stickers_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'stickers'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy duo_stickers_update on storage.objects for update to authenticated
  using (bucket_id = 'stickers' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'stickers' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy duo_stickers_delete on storage.objects for delete to authenticated
  using (bucket_id = 'stickers'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- avatars: видны своему кругу, менять может только владелец
create policy duo_avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars'
         and public.shares_conversation(public.try_uuid((storage.foldername(name))[1])));

create policy duo_avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy duo_avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy duo_avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
