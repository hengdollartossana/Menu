import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';

@Injectable()
export class CafeClock {
  readonly timeZone: string;
  private readonly day: Intl.DateTimeFormat;
  private readonly clock: Intl.DateTimeFormat;

  constructor(@Inject(CONFIG) config: Config) {
    this.timeZone = config.CAFE_TIME_ZONE;
    this.day = new Intl.DateTimeFormat('en-CA', { timeZone: this.timeZone, dateStyle: 'short' });
    this.clock = new Intl.DateTimeFormat('en-GB', { timeZone: this.timeZone, hour: '2-digit', minute: '2-digit' });
  }

  /** Today at the cafe, as YYYY-MM-DD. */
  today(): string {
    return this.day.format(new Date());
  }

  /** 11:29 */
  time(date: Date): string {
    return this.clock.format(date);
  }
}
