import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}
export interface TelegramChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
}
export interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
  migrate_to_chat_id?: number;
}
export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: { id: string; from: TelegramUser; data?: string; message?: TelegramMessage };
}
export interface InlineButton {
  text: string;
  callback_data: string;
  style?: 'primary' | 'success' | 'danger';
}

export class TelegramError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfter?: number,
    readonly migrateToChatId?: number,
  ) {
    super(message);
  }
}

@Injectable()
export class TelegramApi {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  get configured() {
    return Boolean(this.config.TELEGRAM_BOT_TOKEN);
  }

  async call<T>(method: string, params: object = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.config.TELEGRAM_API_URL}/bot${this.config.TELEGRAM_BOT_TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      // The original error can contain the URL, and the URL contains the bot token.
      throw new TelegramError(`${method}: can't reach Telegram (${error instanceof Error ? error.name : 'error'})`, 0);
    }
    const body = (await response.json().catch(() => ({ ok: false, description: 'Not JSON' }))) as {
      ok: boolean;
      result?: T;
      description?: string;
      parameters?: { retry_after?: number; migrate_to_chat_id?: number };
    };
    if (!body.ok)
      throw new TelegramError(
        `${method}: ${body.description}`, response.status, body.parameters?.retry_after, body.parameters?.migrate_to_chat_id,
      );
    return body.result as T;
  }
}
