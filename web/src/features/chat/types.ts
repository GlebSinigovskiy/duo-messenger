export type MessageType = 'text' | 'image' | 'video' | 'voice' | 'circle' | 'sticker';

export type Reaction = { user_id: string; emoji: string };

export type MediaKind = 'image' | 'video' | 'voice' | 'circle' | 'file';

export type MediaMeta = {
  w?: number;
  h?: number;
  duration?: number;
  thumb?: string;
  name?: string;
  size?: number;
  mime?: string;
  wave?: number[];
};

// То, что собирает поле ввода и передаёт на отправку
export type MediaJobInput = {
  kind: MediaKind;
  blob: Blob;
  thumb: Blob | null;
  meta: MediaMeta;
  fileName: string;
};

export type Msg = {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_id: string | null;
  type: MessageType;
  body: string | null;
  media_path: string | null;
  media_meta: MediaMeta;
  sticker_id: string | null;
  reply_to: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  effect: string | null;
  reactions: Reaction[];
  // локальные превью, пока сообщение отправляется (потом берём файл из хранилища)
  local?: { url?: string; thumb?: string };
  // служебное поле: есть только у сообщений, которые ещё не дошли до сервера
  status?: 'sending' | 'failed';
};

export type Profile = {
  id: string;
  display_name: string;
  status: string;
  avatar_path: string | null;
};
