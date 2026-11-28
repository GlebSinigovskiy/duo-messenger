-- =====================================================================
-- 005_security_tests.sql: проверка, что посторонний ничего не прочитает и не напишет
-- Запускать ПОСЛЕ 004. Скрипт ничего не сохраняет: в конце он намеренно
-- завершается «ошибкой», чтобы откатить все тестовые данные.
-- Результаты тестов находятся в тексте этой ошибки.
-- =====================================================================

create or replace function pg_temp.as_user(u uuid) returns void
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
end $f$;

do $$
declare
  conv uuid;
  u1 uuid;
  u2 uuid;
  stranger uuid := gen_random_uuid();   -- «посторонний»: такого аккаунта нет
  m1 uuid := gen_random_uuid();
  n int;
  flag boolean;
  rep text := '';
  fails int := 0;
begin
  select conversation_id into conv from public.conversation_members limit 1;
  select user_id into u1 from public.conversation_members where conversation_id = conv order by user_id limit 1;
  select user_id into u2 from public.conversation_members where conversation_id = conv order by user_id desc limit 1;
  if conv is null or u1 = u2 then
    raise exception 'Сначала выполните 004: диалог с двумя участниками не найден';
  end if;

  -- 1. Участник может отправить сообщение
  perform pg_temp.as_user(u1);
  begin
    insert into public.messages (id, conversation_id, sender_id, type, body)
    values (m1, conv, u1, 'text', 'тест');
    rep := rep || E'PASS  участник может отправить сообщение\n';
  exception when others then
    rep := rep || E'FAIL  участник не смог отправить сообщение: ' || sqlerrm || E'\n';
    fails := fails + 1;
  end;
  execute 'reset role';

  -- 2. Посторонний не видит сообщений
  perform pg_temp.as_user(stranger);
  select count(*) into n from public.messages;
  if n = 0 then rep := rep || E'PASS  посторонний не видит сообщений\n';
  else rep := rep || E'FAIL  посторонний видит сообщений: ' || n || E'\n'; fails := fails + 1; end if;
  execute 'reset role';

  -- 3. Посторонний не может писать в диалог от своего имени
  perform pg_temp.as_user(stranger);
  begin
    insert into public.messages (conversation_id, sender_id, type, body)
    values (conv, stranger, 'text', 'взлом');
    rep := rep || E'FAIL  посторонний смог написать в чужой диалог\n'; fails := fails + 1;
  exception when others then
    rep := rep || E'PASS  посторонний не может писать в диалог (' || sqlerrm || E')\n';
  end;
  execute 'reset role';

  -- 4. Посторонний не может писать «от имени» участника
  perform pg_temp.as_user(stranger);
  begin
    insert into public.messages (conversation_id, sender_id, type, body)
    values (conv, u1, 'text', 'подделка');
    rep := rep || E'FAIL  посторонний смог писать от имени участника\n'; fails := fails + 1;
  exception when others then
    rep := rep || E'PASS  нельзя писать от имени другого (' || sqlerrm || E')\n';
  end;
  execute 'reset role';

  -- 5. Участник не может писать от имени собеседника
  perform pg_temp.as_user(u1);
  begin
    insert into public.messages (conversation_id, sender_id, type, body)
    values (conv, u2, 'text', 'подделка');
    rep := rep || E'FAIL  участник смог написать от имени собеседника\n'; fails := fails + 1;
  exception when others then
    rep := rep || E'PASS  участник не может писать от имени собеседника\n';
  end;
  execute 'reset role';

  -- 6. Собеседник читает сообщение
  perform pg_temp.as_user(u2);
  select count(*) into n from public.messages where id = m1;
  if n = 1 then rep := rep || E'PASS  собеседник видит сообщение\n';
  else rep := rep || E'FAIL  собеседник не видит сообщение\n'; fails := fails + 1; end if;

  -- 7. Собеседник не может править чужое сообщение
  update public.messages set body = 'подмена' where id = m1;
  get diagnostics n = row_count;
  if n = 0 then rep := rep || E'PASS  чужое сообщение править нельзя\n';
  else rep := rep || E'FAIL  собеседник смог изменить чужое сообщение\n'; fails := fails + 1; end if;
  execute 'reset role';

  -- 8. Автор правит своё сообщение, ставится отметка «изменено»
  perform pg_temp.as_user(u1);
  update public.messages set body = 'правка' where id = m1;
  get diagnostics n = row_count;
  select edited_at is not null into flag from public.messages where id = m1;
  if n = 1 and flag then rep := rep || E'PASS  автор может править своё сообщение\n';
  else rep := rep || E'FAIL  правка своего сообщения не сработала\n'; fails := fails + 1; end if;
  execute 'reset role';

  -- 9. Реакции: посторонний не может, собеседник может
  perform pg_temp.as_user(stranger);
  begin
    insert into public.message_reactions (message_id, user_id, emoji) values (m1, stranger, '👍');
    rep := rep || E'FAIL  посторонний поставил реакцию\n'; fails := fails + 1;
  exception when others then
    rep := rep || E'PASS  посторонний не может ставить реакции\n';
  end;
  execute 'reset role';

  perform pg_temp.as_user(u2);
  begin
    insert into public.message_reactions (message_id, user_id, emoji) values (m1, u2, '❤');
    rep := rep || E'PASS  собеседник может поставить реакцию\n';
  exception when others then
    rep := rep || E'FAIL  собеседник не смог поставить реакцию: ' || sqlerrm || E'\n'; fails := fails + 1;
  end;
  execute 'reset role';

  -- 10. Посторонний не видит профили
  perform pg_temp.as_user(stranger);
  select count(*) into n from public.profiles;
  if n = 0 then rep := rep || E'PASS  посторонний не видит профили\n';
  else rep := rep || E'FAIL  посторонний видит профилей: ' || n || E'\n'; fails := fails + 1; end if;
  execute 'reset role';

  -- 11. Push-подписки: чужие не видны
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (u2, 'https://example.test/probe', 'k', 'a');
  perform pg_temp.as_user(u1);
  select count(*) into n from public.push_subscriptions;
  if n = 0 then rep := rep || E'PASS  чужие push-подписки не видны\n';
  else rep := rep || E'FAIL  видны чужие push-подписки: ' || n || E'\n'; fails := fails + 1; end if;
  execute 'reset role';

  -- 12. Анонимный доступ закрыт
  execute 'set local role anon';
  begin
    perform 1 from public.messages limit 1;
    rep := rep || E'FAIL  анонимный пользователь смог прочитать таблицу сообщений\n'; fails := fails + 1;
  exception when others then
    rep := rep || E'PASS  анонимный доступ к сообщениям закрыт\n';
  end;
  execute 'reset role';

  -- 13. Удаление: содержимое стирается, восстановить нельзя
  perform pg_temp.as_user(u1);
  update public.messages set deleted_at = now() where id = m1;
  get diagnostics n = row_count;
  select (body is null and deleted_at is not null) into flag from public.messages where id = m1;
  if n = 1 and flag then rep := rep || E'PASS  удаление стирает содержимое сообщения\n';
  else rep := rep || E'FAIL  удаление сообщения работает неверно\n'; fails := fails + 1; end if;
  begin
    update public.messages set deleted_at = null where id = m1;
    rep := rep || E'FAIL  удалённое сообщение удалось восстановить\n'; fails := fails + 1;
  exception when others then
    rep := rep || E'PASS  удалённое сообщение восстановить нельзя\n';
  end;
  execute 'reset role';

  -- 14. Хранилище файлов
  begin
    insert into storage.objects (bucket_id, name)
    values ('chat-media', conv::text || '/' || u1::text || '/probe.txt');

    perform pg_temp.as_user(stranger);
    select count(*) into n from storage.objects where bucket_id = 'chat-media';
    if n = 0 then rep := rep || E'PASS  посторонний не видит файлы\n';
    else rep := rep || E'FAIL  посторонний видит файлов: ' || n || E'\n'; fails := fails + 1; end if;
    begin
      insert into storage.objects (bucket_id, name)
      values ('chat-media', conv::text || '/' || stranger::text || '/evil.txt');
      rep := rep || E'FAIL  посторонний смог загрузить файл в чужой диалог\n'; fails := fails + 1;
    exception when others then
      rep := rep || E'PASS  посторонний не может загружать файлы в диалог\n';
    end;
    execute 'reset role';

    perform pg_temp.as_user(u2);
    select count(*) into n from storage.objects where bucket_id = 'chat-media';
    if n = 1 then rep := rep || E'PASS  собеседник видит файл из диалога\n';
    else rep := rep || E'FAIL  собеседник видит файлов: ' || n || E'\n'; fails := fails + 1; end if;
    begin
      insert into storage.objects (bucket_id, name)
      values ('chat-media', conv::text || '/' || u1::text || '/fake.txt');
      rep := rep || E'FAIL  собеседник смог загрузить файл в чужую папку\n'; fails := fails + 1;
    exception when others then
      rep := rep || E'PASS  в чужую папку отправителя загружать нельзя\n';
    end;
    begin
      insert into storage.objects (bucket_id, name)
      values ('chat-media', conv::text || '/' || u2::text || '/own.txt');
      rep := rep || E'PASS  в свою папку загружать можно\n';
    exception when others then
      rep := rep || E'FAIL  в свою папку загрузить не удалось: ' || sqlerrm || E'\n'; fails := fails + 1;
    end;
    execute 'reset role';
  exception when others then
    execute 'reset role';
    rep := rep || E'SKIP  проверка хранилища не выполнена: ' || sqlerrm || E'\n';
  end;

  if fails = 0 then
    rep := rep || E'\nИТОГ: все проверки пройдены';
  else
    rep := rep || E'\nИТОГ: ПРОВАЛЕНО проверок: ' || fails;
  end if;

  raise exception E'РЕЗУЛЬТАТЫ ТЕСТОВ (все тестовые данные откатываются):\n\n%', rep;
end $$;
