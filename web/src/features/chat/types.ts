export type MessageType = 'text' | 'image' | 'video' | 'voice' | 'circle' | 'sticker';

export type Reaction = { user_id: string; emoji: string };

export type Msg = {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_id: string | null;
  type: MessageType;
  body: string | null;
  media_path: string | null;
  media_meta: Record<string, unknown>;
  sticker_id: string | null;
  reply_to: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  reactions: Reaction[];
  // служебное поле: есть только у сообщений, которые ещё не дошли до сервера
  status?: 'sending' | 'failed';
};

export type Profile = {
  id: string;
  display_name: string;
  status: string;
  avatar_path: string | null;
};
