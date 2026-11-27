import { config } from 'dotenv';
import * as path from 'node:path';
import { z } from 'zod';
const environment = process.env.NODE_ENV || 'development';
const envPath = path.resolve(process.cwd(), `.env.${environment}`);
config({
  path: envPath,
});

console.log(`🌱 Environment loaded: .env.${environment}`);

export const appEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_PREFIX: z.string().trim().min(1).default('api'),
  SWAGGER_PATH: z.string().trim().min(1).default('api/docs'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().trim().min(1).default('7d'),
  THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),
  SMS_SEND_URL: z.string().url('SMS_SEND_URL must be a valid URL').optional(),
  SMS_BALANCE_CHECK_ENDPOINT: z.string().url('SMS_BALANCE_CHECK_ENDPOINT must be a valid URL').optional(),
  SMS_SENDER_ID: z.string().trim().min(1, 'SMS_SENDER_ID cannot be empty').optional(),
  SMS_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  SMS_ENCRYPTION_KEY: z.string().min(32, 'SMS_ENCRYPTION_KEY must be at least 32 characters'),
  APP_NAME: z.string().trim().min(1).default('MillCloud'),
  TRIAL_PERIOD_DAYS: z.coerce.number().int().positive().default(14),
  FREE_TRIAL_SLUG: z.string().trim().min(1).default('free-trial'),
  SSL_STORE_ID: z.string().trim().min(1).default('alloc69fbec8c99a7a'),
  SSL_STORE_PASSWORD: z.string().trim().min(1).default('alloc69fbec8c99a7a@ssl'),
  SSL_API_URL: z.string().url('SSL_API_URL must be a valid URL').default('https://sandbox.sslcommerz.com/gwprocess/v4/api.php'),
  APP_LINK: z.string().url('APP_LINK must be a valid URL').default('http://localhost:3000'),
  API_BASE_URL: z.string().url('API_BASE_URL must be a valid URL').default('http://localhost:5000'),
  DEFAULT_MILLING_KG_PER_MON: z.coerce.number().positive().default(31.5),
  DEFAULT_TUS_KG_PER_MON: z.coerce.number().positive().default(8),
  DEFAULT_EMAIL: z.string().email('DEFAULT_EMAIL must be a valid email').default('ashikmamud187@gmail.com'),
  DEFAULT_NUMBER: z.string().trim().min(1, 'DEFAULT_NUMBER cannot be empty').default('01610849175'),
  SENDER_NAME: z.string().trim().min(1, 'SENDER_NAME cannot be empty').default('MillCloud'),
  BREVO_API_KEY: z.string().trim().min(1, 'BREVO_API_KEY cannot be empty').default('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'),
  SENDER_EMAIL: z.string().email('SENDER_EMAIL must be a valid email').default('xO9Y0@example.com'),
});

export type AppEnv = z.infer<typeof appEnvSchema>;