import { DbClient, getDb } from '../db/client';
import { newId } from './crypto';
import { recordAudit } from './audit';

export interface PlanDefinition {
  code: 'starter' | 'growth' | 'enterprise';
  name: string;
  monthlyBaseUsd: number;
  includedTokens: number;
  overagePer1kUsd: number;
  monthlyTokenLimit: number;
  monthlySpendLimitUsd: number;
  maxConcurrentExecutions: number;
}

export const PLANS: Record<'starter' | 'growth' | 'enterprise', PlanDefinition> = {
  starter: {
    code: 'starter',
    name: 'Starter Workspace',
    monthlyBaseUsd: 29,
    includedTokens: 500_000,
    overagePer1kUsd: 0.002,
    monthlyTokenLimit: 500_000,
    monthlySpendLimitUsd: 50,
    maxConcurrentExecutions: 5,
  },
  growth: {
    code: 'growth',
    name: 'Growth Scale',
    monthlyBaseUsd: 149,
    includedTokens: 5_000_000,
    overagePer1kUsd: 0.0015,
    monthlyTokenLimit: 5_000_000,
    monthlySpendLimitUsd: 350,
    maxConcurrentExecutions: 20,
  },
  enterprise: {
    code: 'enterprise',
    name: 'Enterprise Dedicated',
    monthlyBaseUsd: 599,
    includedTokens: 25_000_000,
    overagePer1kUsd: 0.001,
    monthlyTokenLimit: 25_000_000,
    monthlySpendLimitUsd: 2000,
    maxConcurrentExecutions: 100,
  },
};

export function currentBillingPeriod(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function checkTenantQuota(tenantId: string): Promise<{
  allowed: boolean;
  reason?: string;
  usedTokens: number;
  tokenLimit: number;
  usedSpendUsd: number;
  spendLimitUsd: number;
}> {
  const db = await getDb();
  const period = currentBillingPeriod();

  const tenantRes = await db.query<{
    status: string;
    monthly_token_limit: string | number;
    monthly_spend_limit_usd: string | number;
  }>(
    'SELECT status, monthly_token_limit, monthly_spend_limit_usd FROM tenants WHERE id = $1',
    [tenantId]
  );
  if (!tenantRes.rows.length) {
    return { allowed: false, reason: 'Tenant not found', usedTokens: 0, tokenLimit: 0, usedSpendUsd: 0, spendLimitUsd: 0 };
  }
  const tenant = tenantRes.rows[0];
  if (tenant.status !== 'active') {
    return { allowed: false, reason: 'Tenant workspace is suspended', usedTokens: 0, tokenLimit: 0, usedSpendUsd: 0, spendLimitUsd: 0 };
  }

  const usageRes = await db.query<{ tokens: string | number; spend: string | number }>(
    `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens,
            COALESCE(SUM(cost_usd), 0) AS spend
     FROM usage_records
     WHERE tenant_id = $1 AND billing_period = $2`,
    [tenantId, period]
  );

  const usedTokens = Number(usageRes.rows[0]?.tokens || 0);
  const usedSpendUsd = Number(usageRes.rows[0]?.spend || 0);
  const tokenLimit = Number(tenant.monthly_token_limit);
  const spendLimitUsd = Number(tenant.monthly_spend_limit_usd);

  if (usedTokens >= tokenLimit) {
    return {
      allowed: false,
      reason: `Monthly token quota exceeded (${usedTokens.toLocaleString()} / ${tokenLimit.toLocaleString()})`,
      usedTokens,
      tokenLimit,
      usedSpendUsd,
      spendLimitUsd,
    };
  }
  if (usedSpendUsd >= spendLimitUsd) {
    return {
      allowed: false,
      reason: `Monthly spend cap exceeded ($${usedSpendUsd.toFixed(4)} / $${spendLimitUsd.toFixed(2)})`,
      usedTokens,
      tokenLimit,
      usedSpendUsd,
      spendLimitUsd,
    };
  }

  return { allowed: true, usedTokens, tokenLimit, usedSpendUsd, spendLimitUsd };
}

export async function recordUsage(
  params: {
    tenantId: string;
    executionId: string;
    agentId: string;
    providerType: string;
    model: string;
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
  },
  dbOverride?: DbClient
): Promise<void> {
  const db = dbOverride || (await getDb());
  const period = currentBillingPeriod();
  await db.query(
    `INSERT INTO usage_records
      (id, tenant_id, execution_id, agent_id, provider_type, model, prompt_tokens, completion_tokens, cost_usd, billing_period)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      newId('usg'),
      params.tenantId,
      params.executionId,
      params.agentId,
      params.providerType,
      params.model,
      params.promptTokens,
      params.completionTokens,
      params.costUsd,
      period,
    ]
  );
}

export async function simulateMonthlyInvoice(tenantId: string, billingPeriod = currentBillingPeriod()) {
  const db = await getDb();
  const subRes = await db.query<any>('SELECT * FROM subscriptions WHERE tenant_id = $1', [tenantId]);
  const sub = subRes.rows[0];
  const planCode = (sub?.plan_code || 'starter') as 'starter' | 'growth' | 'enterprise';
  const plan = PLANS[planCode];

  const usageRes = await db.query<{ tokens: string | number; spend: string | number }>(
    `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens,
            COALESCE(SUM(cost_usd), 0) AS spend
     FROM usage_records WHERE tenant_id = $1 AND billing_period = $2`,
    [tenantId, billingPeriod]
  );
  const totalTokens = Number(usageRes.rows[0]?.tokens || 0);
  const meteredSpend = Number(usageRes.rows[0]?.spend || 0);
  const overageTokens = Math.max(0, totalTokens - Number(sub?.included_tokens ?? plan.includedTokens));
  const overageUsd = (overageTokens / 1000) * Number(sub?.overage_per_1k_usd ?? plan.overagePer1kUsd);
  const baseUsd = Number(sub?.monthly_base_usd ?? plan.monthlyBaseUsd);
  const usageAmountUsd = Number((meteredSpend + overageUsd).toFixed(4));
  const totalAmountUsd = Number((baseUsd + usageAmountUsd).toFixed(4));

  const id = newId('inv');
  await db.query(
    `INSERT INTO invoices (id, tenant_id, billing_period, plan_code, base_amount_usd, usage_amount_usd, total_amount_usd, total_tokens, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'simulated_open')
     ON CONFLICT (tenant_id, billing_period) DO UPDATE SET
       plan_code = EXCLUDED.plan_code,
       base_amount_usd = EXCLUDED.base_amount_usd,
       usage_amount_usd = EXCLUDED.usage_amount_usd,
       total_amount_usd = EXCLUDED.total_amount_usd,
       total_tokens = EXCLUDED.total_tokens`,
    [id, tenantId, billingPeriod, planCode, baseUsd, usageAmountUsd, totalAmountUsd, totalTokens]
  );

  const invRes = await db.query<any>(
    'SELECT * FROM invoices WHERE tenant_id = $1 AND billing_period = $2',
    [tenantId, billingPeriod]
  );
  return invRes.rows[0];
}

export async function switchTenantPlan(params: {
  tenantId: string;
  planCode: 'starter' | 'growth' | 'enterprise';
  actorUserId: string;
  actorEmail: string;
  actorRole: string;
  requestId?: string;
}) {
  const db = await getDb();
  const plan = PLANS[params.planCode];
  const now = new Date();
  const end = new Date(now.getTime() + 30 * 86400 * 1000);

  await db.transaction(async (tx) => {
    await tx.query(
      `UPDATE tenants
       SET plan = $2,
           monthly_token_limit = $3,
           monthly_spend_limit_usd = $4,
           max_concurrent_executions = $5,
           updated_at = NOW()
       WHERE id = $1`,
      [params.tenantId, plan.code, plan.monthlyTokenLimit, plan.monthlySpendLimitUsd, plan.maxConcurrentExecutions]
    );

    await tx.query(
      `INSERT INTO subscriptions (id, tenant_id, plan_code, plan_name, monthly_base_usd, included_tokens, overage_per_1k_usd, status, current_period_start, current_period_end)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'active',$8,$9)
       ON CONFLICT (tenant_id) DO UPDATE SET
         plan_code = EXCLUDED.plan_code,
         plan_name = EXCLUDED.plan_name,
         monthly_base_usd = EXCLUDED.monthly_base_usd,
         included_tokens = EXCLUDED.included_tokens,
         overage_per_1k_usd = EXCLUDED.overage_per_1k_usd,
         updated_at = NOW()`,
      [
        newId('sub'),
        params.tenantId,
        plan.code,
        plan.name,
        plan.monthlyBaseUsd,
        plan.includedTokens,
        plan.overagePer1kUsd,
        now.toISOString(),
        end.toISOString(),
      ]
    );

    await recordAudit(
      {
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
        action: 'billing.plan_changed',
        resourceType: 'subscription',
        resourceId: params.tenantId,
        requestId: params.requestId,
        metadata: { plan_code: plan.code, monthly_base_usd: plan.monthlyBaseUsd },
      },
      tx
    );
  });

  return simulateMonthlyInvoice(params.tenantId);
}
