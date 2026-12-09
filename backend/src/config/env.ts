import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().default('pglite://./data/agentsphere-pg'),
  REDIS_URL: z.string().optional().default(''),
  AI_SERVICE_URL: z.string().default('http://127.0.0.1:8001'),
  AI_SERVICE_API_KEY: z.string().default('local-internal-service-token-dev'),
  JWT_ACCESS_SECRET: z.string().min(16).default('agentsphere-dev-access-secret-key-2026-32chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('agentsphere-dev-refresh-secret-key-2026-32chars'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  ENCRYPTION_MASTER_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_MASTER_KEY must be 64 hex chars (32 bytes)')
    .default('8f4e2c1a9b7d60354e2f1a8c9d7b60543e2f1a8c9d7b60543e2f1a8c9d7b6054'),
  SEED_USER_PASSWORD: z.string().default('AgentSphere@2026!'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
