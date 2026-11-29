import { z } from 'zod';

export const appEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_PREFIX: z.string().trim().min(1).default('api/v1'),
  SWAGGER_PATH: z.string().trim().min(1).default('api/docs'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('7d'),
  SSL_STORE_ID: z.string().trim().optional(),
  SSL_STORE_PASSWORD: z.string().trim().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().trim().optional(),
  CLOUDINARY_API_KEY: z.string().trim().optional(),
  CLOUDINARY_API_SECRET: z.string().trim().optional(),
  SSL_API_URL: z
    .string()
    .url()
    .default('https://sandbox.sslcommerz.com/gwprocess/v4/api.php'),
});

export type AppEnv = z.infer<typeof appEnvSchema>;
