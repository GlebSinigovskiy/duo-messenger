import { createClient } from '@supabase/supabase-js';

// Адрес проекта и ПУБЛИЧНЫЙ (publishable) ключ. Их безопасно хранить в коде и в GitHub:
// доступ к данным защищён правилами RLS в базе, а не секретностью этого ключа.
// Секретные ключи (secret / service_role) сюда никогда не вставляются.
export const SUPABASE_URL = 'https://rbvgprqamodthezqqblk.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_UI7uoQ0VGXOj_F-4Ir-8JQ__zhaA7F7';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,      // оставаться авторизованным
    autoRefreshToken: true,
    detectSessionInUrl: false
  }
});
