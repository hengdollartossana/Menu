import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { safeEqual } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { CONFIG, type Config } from '../config.js';
import type { TelegramUpdate } from './telegram-api.js';
import { TelegramService } from './telegram.service.js';

@Controller('telegram/webhook')
export class WebhookController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly telegram: TelegramService,
  ) {}

  /** Telegram sends the secret we gave to setWebhook. A failure here (5xx) makes Telegram try again. */
  @Post()
  @HttpCode(200)
  async receive(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() update: TelegramUpdate) {
    const expected = this.config.TELEGRAM_WEBHOOK_SECRET;
    if (!expected || !secret || !safeEqual(secret, expected)) throw new AppError('UNAUTHORIZED', 'Wrong secret');
    await this.telegram.handleUpdate(update);
    return { ok: true };
  }
}
