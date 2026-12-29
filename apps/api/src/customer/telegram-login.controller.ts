import { Controller, Get, Inject, Logger, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHash, createPublicKey, verify, type webcrypto } from 'node:crypto';
import { readCookie } from '../common/cookies.js';
import { randomToken, safeEqual, sign, unsign } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { CONFIG, type Config } from '../config.js';
import type { Customer } from '../orders/orders.service.js';
import { CUSTOMER_COOKIE } from './customer-session.js';

const ISSUER = 'https://oauth.telegram.org';
const LOGIN_COOKIE = 'cafe_tg_login';

interface Login {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
}

interface Claims {
  iss: string;
  aud: string | number;
  exp: number;
  nonce?: string;
  sub: string;
  id?: number;
  name?: string;
}

/**
 * Optional login for customers, using Telegram's OpenID Connect flow with PKCE.
 * https://core.telegram.org/bots/telegram-login
 */
@Controller('auth/telegram')
export class TelegramLoginController {
  private readonly log = new Logger(TelegramLoginController.name);
  private readonly redirectUri: string;
  private readonly secure: boolean;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.redirectUri = new URL('/api/auth/telegram/callback', config.PUBLIC_WEB_URL).href;
    this.secure = config.PUBLIC_WEB_URL.startsWith('https:');
  }

  @Get('start')
  start(@Query('returnTo') returnTo: string, @Res() res: Response) {
    if (!this.config.TELEGRAM_LOGIN_CLIENT_ID || !this.config.TELEGRAM_LOGIN_CLIENT_SECRET)
      throw new AppError('NOT_FOUND', 'Telegram login is off');
    const login: Login = {
      state: randomToken(),
      nonce: randomToken(),
      verifier: randomToken(),
      // Only paths of the customer app, so this can't send people to another site.
      returnTo: /^(\/t\/[\w-]+)(\/[\w-]+)*$/.test(returnTo) ? returnTo : '/',
    };
    this.setCookie(res, LOGIN_COOKIE, sign(login, this.config.AUTH_SECRET, 600), 600);
    const url = new URL(`${ISSUER}/auth`);
    url.search = new URLSearchParams({
      client_id: this.config.TELEGRAM_LOGIN_CLIENT_ID,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid profile',
      state: login.state,
      nonce: login.nonce,
      code_challenge: createHash('sha256').update(login.verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    res.redirect(url.href);
  }

  @Get('callback')
  async callback(@Query('code') code: string, @Query('state') state: string, @Req() req: Request, @Res() res: Response) {
    const login = unsign<Login>(readCookie(req, LOGIN_COOKIE), this.config.AUTH_SECRET);
    res.clearCookie(LOGIN_COOKIE, { path: '/' });
    if (!login) return res.redirect('/');
    // Cancelled or failed logins go back to checkout, where ordering as a guest still works.
    if (typeof code === 'string' && typeof state === 'string' && safeEqual(state, login.state)) {
      try {
        const claims = await this.exchange(code, login);
        const customer: Customer = {
          telegramUserId: String(claims.id ?? claims.sub),
          name: (claims.name ?? 'Telegram user').slice(0, 60),
        };
        const maxAge = 30 * 24 * 3600;
        this.setCookie(res, CUSTOMER_COOKIE, sign(customer, this.config.AUTH_SECRET, maxAge), maxAge);
      } catch (error) {
        this.log.warn(`Telegram login failed: ${String(error)}`);
      }
    }
    res.redirect(login.returnTo);
  }

  private async exchange(code: string, login: Login): Promise<Claims> {
    const clientId = this.config.TELEGRAM_LOGIN_CLIENT_ID!;
    const basic = Buffer.from(`${clientId}:${this.config.TELEGRAM_LOGIN_CLIENT_SECRET}`).toString('base64');
    const response = await fetch(`${ISSUER}/token`, {
      method: 'POST',
      headers: { authorization: `Basic ${basic}` },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.redirectUri,
        client_id: clientId,
        code_verifier: login.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Token endpoint answered ${response.status}`);
    const { id_token } = (await response.json()) as { id_token: string };
    const claims = await this.verifyIdToken(id_token);
    if (claims.iss !== ISSUER || String(claims.aud) !== clientId) throw new Error('ID token is for somebody else');
    if (claims.exp * 1000 <= Date.now()) throw new Error('ID token expired');
    if (claims.nonce !== login.nonce) throw new Error('ID token nonce differs');
    return claims;
  }

  private async verifyIdToken(token: string): Promise<Claims> {
    const [head = '', body = '', signature = ''] = token.split('.');
    const { alg, kid } = JSON.parse(Buffer.from(head, 'base64url').toString()) as { alg: string; kid?: string };
    // RS256 is Telegram's default. ES256 can be picked in @BotFather.
    if (alg !== 'RS256' && alg !== 'ES256') throw new Error(`Unsupported signature ${alg}`);
    const response = await fetch(`${ISSUER}/.well-known/jwks.json`, { signal: AbortSignal.timeout(10_000) });
    const { keys } = (await response.json()) as { keys: (webcrypto.JsonWebKey & { kid?: string })[] };
    const jwk = keys.find((k) => k.kid === kid && k.kty === (alg === 'RS256' ? 'RSA' : 'EC'));
    if (!jwk) throw new Error('Unknown signing key');
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    const ok = verify('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'));
    if (!ok) throw new Error('Bad ID token signature');
    return JSON.parse(Buffer.from(body, 'base64url').toString()) as Claims;
  }

  private setCookie(res: Response, name: string, value: string, maxAgeSeconds: number) {
    res.cookie(name, value, { httpOnly: true, secure: this.secure, sameSite: 'lax', path: '/', maxAge: maxAgeSeconds * 1000 });
  }
}
