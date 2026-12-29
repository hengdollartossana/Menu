import { loadConfig } from '../config.js';
import { TelegramApi } from '../telegram/telegram-api.js';

/** Tells Telegram where to send button presses. Run it again when the address or the secret changes. */
const config = loadConfig();
const api = new TelegramApi(config);
if (!api.configured) throw new Error('Set TELEGRAM_BOT_TOKEN first');
const url = new URL('/api/telegram/webhook', config.PUBLIC_WEB_URL).href;
if (!url.startsWith('https:')) throw new Error('Telegram only sends to https addresses. Set PUBLIC_WEB_URL.');
await api.call('setWebhook', {
  url,
  secret_token: config.TELEGRAM_WEBHOOK_SECRET,
  allowed_updates: ['message', 'callback_query'],
});
await api.call('setMyCommands', {
  commands: [{ command: 'join', description: 'Ask the admin to add you to the staff list' }],
  scope: { type: 'all_group_chats' },
});
console.log(`Webhook set to ${url}`);
