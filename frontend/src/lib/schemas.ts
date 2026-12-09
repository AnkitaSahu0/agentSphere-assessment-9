import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Enter a valid work email address'),
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z.object({
  organizationName: z.string().min(2, 'Organization name must be at least 2 characters').max(80),
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(80),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  plan: z.enum(['starter', 'growth', 'enterprise']),
});

export const createAgentSchema = z.object({
  name: z.string().min(2, 'Agent name is required').max(80),
  description: z.string().max(400).optional().default(''),
  system_prompt: z.string().min(10, 'System prompt must be at least 10 characters'),
  max_steps: z.coerce.number().int().min(1).max(25),
  max_cost_usd: z.coerce.number().positive().max(25),
  temperature: z.coerce.number().min(0).max(2),
  retrieval_top_k: z.coerce.number().int().min(0).max(20),
});
