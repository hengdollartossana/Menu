import {
  Body, type CanActivate, Controller, type ExecutionContext, Get, HttpCode, Inject, Injectable, Post, Req, Res, UseGuards,
} from '@nestjs/common';
import { loginSchema } from '@cafe/shared';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { readCookie } from '../common/cookies.js';
import { hashPassword, randomToken, sha256, verifyPassword } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { valid } from '../common/zod.pipe.js';
import { CONFIG, type Config } from '../config.js';
import { DB, type Database } from '../db/database.js';
import { admins, adminSessions } from '../db/schema.js';

const COOKIE = 'cafe_admin';
const SESSION_DAYS = 7;

export interface AdminRequest extends Request {
  admin: { id: string; email: string };
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(DB) private readonly db: Database) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const token = readCookie(req, COOKIE);
    if (token) {
      const [row] = await this.db
        .select({ id: admins.id, email: admins.email })
        .from(adminSessions)
        .innerJoin(admins, eq(admins.id, adminSessions.adminId))
        .where(and(eq(adminSessions.tokenHash, sha256(token)), gt(adminSessions.expiresAt, new Date())));
      if (row) {
        req.admin = row;
        return true;
      }
    }
    throw new AppError('UNAUTHORIZED', 'Sign in first');
  }
}

@Controller('admin')
export class AuthController {
  /** Checked when the email is unknown, so response time doesn't reveal which emails exist. */
  private readonly decoy = hashPassword(randomToken());

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    private readonly limiter: RateLimiter,
  ) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(valid(loginSchema)) body: { email: string; password: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const email = body.email.toLowerCase();
    this.limiter.use(`login:ip:${req.ip}`, 30, 15);
    this.limiter.use(`login:email:${email}`, 10, 15);
    const [admin] = await this.db.select().from(admins).where(eq(admins.email, email));
    const ok = await verifyPassword(body.password, admin?.passwordHash ?? (await this.decoy));
    if (!admin || !ok) throw new AppError('UNAUTHORIZED', 'Wrong email or password');
    this.limiter.reset(`login:email:${email}`);

    const token = randomToken();
    const maxAge = SESSION_DAYS * 24 * 3600 * 1000;
    await this.db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
    await this.db.insert(adminSessions).values({
      tokenHash: sha256(token), adminId: admin.id, expiresAt: new Date(Date.now() + maxAge),
    });
    // SameSite=Strict is what protects the dashboard from forged cross-site requests.
    res.cookie(COOKIE, token, {
      httpOnly: true, sameSite: 'strict', secure: this.config.PUBLIC_WEB_URL.startsWith('https:'), path: '/', maxAge,
    });
    return { email: admin.email };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req, COOKIE);
    if (token) await this.db.delete(adminSessions).where(eq(adminSessions.tokenHash, sha256(token)));
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('session')
  @UseGuards(AdminGuard)
  current(@Req() req: AdminRequest) {
    return { email: req.admin.email };
  }
}
