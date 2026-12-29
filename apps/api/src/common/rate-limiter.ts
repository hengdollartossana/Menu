import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { AppError } from './errors.js';

/**
 * Fixed windows in memory. Enough for one API process, which is what v1 runs.
 * Move the counters to Postgres or Redis before running more than one.
 *
 * Everyone in the cafe shares one IP address on its Wi-Fi, so keep IP limits generous
 * and put the tight limits on something narrower, such as a table or an email.
 */
@Injectable()
export class RateLimiter implements OnModuleDestroy {
  private readonly windows = new Map<string, { count: number; resetsAt: number }>();
  private readonly cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, w] of this.windows) if (w.resetsAt <= now) this.windows.delete(key);
  }, 60_000).unref();

  /** Counts one use and throws when the key is over its limit. */
  use(key: string, limit: number, windowMinutes: number) {
    const now = Date.now();
    let window = this.windows.get(key);
    if (!window || window.resetsAt <= now) {
      window = { count: 0, resetsAt: now + windowMinutes * 60_000 };
      this.windows.set(key, window);
    }
    window.count += 1;
    if (window.count > limit) throw new AppError('TOO_MANY_REQUESTS', 'Too many tries. Wait a few minutes.');
  }

  reset(key: string) {
    this.windows.delete(key);
  }

  onModuleDestroy() {
    clearInterval(this.cleanup);
  }
}
