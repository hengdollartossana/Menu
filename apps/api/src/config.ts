import { z } from 'zod';

const blankAsMissing = (v: unknown) => (v === '' ? undefined : v);
const optional = z.preprocess(blankAsMissing, z.string().optional());

const envSchema = z
  .object({
    PORT: z.preprocess(blankAsMissing, z.coerce.number().int().default(4000)),
    DATABASE_URL: z.string().min(1),
    /** Where customers and admins open the site. Used in links, cookies and the Telegram login redirect. */
    PUBLIC_WEB_URL: z.preprocess(blankAsMissing, z.url().default('http://localhost:3000')),
    /** Signs the customer's Telegram login cookie. */
    AUTH_SECRET: z.string().min(32),
    CAFE_TIME_ZONE: z.preprocess(blankAsMissing, z.string().default('Asia/Phnom_Penh')),
    /** How many proxies sit in front of the API. The Next.js server is one. */
    TRUST_PROXY_HOPS: z.preprocess(blankAsMissing, z.coerce.number().int().min(0).default(1)),

    TELEGRAM_BOT_TOKEN: optional,
    TELEGRAM_WEBHOOK_SECRET: z.preprocess(blankAsMissing, z.string().regex(/^[\w-]{24,256}$/).optional()),
    TELEGRAM_API_URL: z.preprocess(blankAsMissing, z.url().default('https://api.telegram.org')),
    TELEGRAM_LOGIN_CLIENT_ID: optional,
    TELEGRAM_LOGIN_CLIENT_SECRET: optional,

    STORAGE_DRIVER: z.preprocess(blankAsMissing, z.enum(['local', 's3']).default('local')),
    LOCAL_UPLOAD_DIR: z.preprocess(blankAsMissing, z.string().default('uploads')),
    S3_ENDPOINT: optional,
    S3_REGION: z.preprocess(blankAsMissing, z.string().default('auto')),
    S3_BUCKET: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    S3_PUBLIC_URL: optional,
  })
  .superRefine((env, ctx) => {
    if (env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_WEBHOOK_SECRET)
      ctx.addIssue({ code: 'custom', path: ['TELEGRAM_WEBHOOK_SECRET'], message: 'Required with TELEGRAM_BOT_TOKEN' });
    if (env.STORAGE_DRIVER === 's3')
      for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_URL'] as const)
        if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'Required when STORAGE_DRIVER=s3' });
  });

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Check the environment variables:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

export const CONFIG = Symbol('CONFIG');
