import { type DynamicModule, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import type pg from 'pg';
import { AuthController, AdminGuard } from './admin/auth.js';
import { CafeController } from './admin/cafe.controller.js';
import { CatalogController } from './admin/catalog.controller.js';
import { AdminOrdersController } from './admin/orders.controller.js';
import { CafeClock } from './common/cafe-clock.js';
import { RateLimiter } from './common/rate-limiter.js';
import { SettingsService } from './common/settings.service.js';
import { CONFIG, type Config } from './config.js';
import { CustomerSession } from './customer/customer-session.js';
import { CustomerController } from './customer/customer.controller.js';
import { FindOrderController } from './customer/find-order.controller.js';
import { TelegramLoginController } from './customer/telegram-login.controller.js';
import { DB, openDatabase } from './db/database.js';
import { OrdersService } from './orders/orders.service.js';
import { PricingService } from './orders/pricing.service.js';
import { FilesController } from './storage/files.controller.js';
import { StorageService } from './storage/storage.service.js';
import { TelegramApi } from './telegram/telegram-api.js';
import { TelegramService } from './telegram/telegram.service.js';
import { WebhookController } from './telegram/webhook.controller.js';

const POOL = Symbol('POOL');

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: pg.Pool) {}
  onApplicationShutdown() {
    return this.pool.end();
  }
}

@Module({})
export class AppModule {
  static with(config: Config): DynamicModule {
    const { db, pool } = openDatabase(config.DATABASE_URL);
    return {
      module: AppModule,
      controllers: [
        CustomerController,
        FindOrderController,
        TelegramLoginController,
        WebhookController,
        AuthController,
        AdminOrdersController,
        CatalogController,
        CafeController,
        ...(config.STORAGE_DRIVER === 'local' ? [FilesController] : []),
      ],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: DB, useValue: db },
        { provide: POOL, useValue: pool },
        PoolCloser,
        AdminGuard,
        CafeClock,
        CustomerSession,
        OrdersService,
        PricingService,
        RateLimiter,
        SettingsService,
        StorageService,
        TelegramApi,
        TelegramService,
      ],
    };
  }
}
