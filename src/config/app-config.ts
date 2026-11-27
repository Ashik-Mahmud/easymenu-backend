import 'dotenv/config';

import { appEnvSchema } from './app-config.schema';

const env = appEnvSchema.parse(process.env);

export const appConfig = {
  server: {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    apiPrefix: env.API_PREFIX,
    swaggerPath: env.SWAGGER_PATH,
  },
  database: {
    url: env.DATABASE_URL,
  },
  jwt: {
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  },
  throttler: {
    ttlMs: env.THROTTLE_TTL_MS,
    limit: env.THROTTLE_LIMIT,
  },
  sms: {
    sendUrl: env.SMS_SEND_URL ?? null,
    senderId: env.SMS_SENDER_ID ?? null,
    timeoutMs: env.SMS_TIMEOUT_MS,
    enabled: Boolean(env.SMS_SEND_URL && env.SMS_SENDER_ID),
    SMS_BALANCE_CHECK_ENDPOINT: env.SMS_BALANCE_CHECK_ENDPOINT ?? null,
  },
  smsEncryptionKey: env.SMS_ENCRYPTION_KEY,
  appName: env.APP_NAME,
  appLink: env.APP_LINK,
  apiBaseUrl: env.API_BASE_URL,
  trialPeriodDays: env.TRIAL_PERIOD_DAYS,
  freeTrialSlug: env.FREE_TRIAL_SLUG,
  sslCommerz: {
    storeId: env.SSL_STORE_ID,
    storePassword: env.SSL_STORE_PASSWORD,
    apiUrl: env.SSL_API_URL,
  },
  email: {
    senderName: env.SENDER_NAME,
    defaultEmail: env.SENDER_EMAIL,
    breavoApiKey: env.BREVO_API_KEY,
  },

  defaultMillingKgPerMon: env.DEFAULT_MILLING_KG_PER_MON,
  defaultTusKgPerMon: env.DEFAULT_TUS_KG_PER_MON,
  millSettings: {
    defaultMillingKgPerMon: env.DEFAULT_MILLING_KG_PER_MON,
    defaultTusKgPerMon: env.DEFAULT_TUS_KG_PER_MON,
  },
  app: {
    defaultEmail: env.DEFAULT_EMAIL,
    defaultPhone: env.DEFAULT_NUMBER,
  }
} as const;

export type AppConfig = typeof appConfig;
