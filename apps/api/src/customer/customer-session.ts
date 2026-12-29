import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { readCookie } from '../common/cookies.js';
import { unsign } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import type { Customer } from '../orders/orders.service.js';

export const CUSTOMER_COOKIE = 'cafe_customer';

@Injectable()
export class CustomerSession {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  /** The Telegram account, when the customer chose to log in. Guests are null. */
  read(req: Request): Customer | null {
    return unsign<Customer>(readCookie(req, CUSTOMER_COOKIE), this.config.AUTH_SECRET);
  }
}
