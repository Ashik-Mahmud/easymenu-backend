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
    secret: env.JWT_SECRET,
    expiresIn: env.JWT_EXPIRES_IN,
  },
  sslCommerz: {
    storeId: env.SSL_STORE_ID ?? '',
    storePassword: env.SSL_STORE_PASSWORD ?? '',
    apiUrl: env.SSL_API_URL,
  },
  throttler: {
    ttlMs: 60 * 1000, // 1 minute in milliseconds
    limit: 10, // Limit to 10 requests per minute
  },
} as const;

export type AppConfig = typeof appConfig;
