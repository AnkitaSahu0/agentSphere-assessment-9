import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import {
  PLANS,
  checkTenantQuota,
  currentBillingPeriod,
  simulateMonthlyInvoice,
  switchTenantPlan,
} from '../services/billing';

const router = Router();
router.use(requireAuth);

const changePlanSchema = z.object({
  plan_code: z.enum(['starter', 'growth', 'enterprise']),
});

router.get('/summary', requirePermission('billing:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const period = currentBillingPeriod();
    const quota = await checkTenantQuota(req.auth!.tenantId);
    const subRes = await db.query('SELECT * FROM subscriptions WHERE tenant_id = $1', [req.auth!.tenantId]);
    const invoice = await simulateMonthlyInvoice(req.auth!.tenantId, period);
    const invoicesRes = await db.query(
      'SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY billing_period DESC LIMIT 12',
      [req.auth!.tenantId]
    );
    const byModelRes = await db.query(
      `SELECT provider_type, model,
              COUNT(*) AS call_count,
              COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS total_tokens,
              COALESCE(SUM(cost_usd), 0) AS total_cost_usd
       FROM usage_records
       WHERE tenant_id = $1 AND billing_period = $2
       GROUP BY provider_type, model
       ORDER BY total_tokens DESC`,
      [req.auth!.tenantId, period]
    );

    res.json({
      period,
      quota,
      subscription: subRes.rows[0] || null,
      currentInvoice: invoice,
      invoices: invoicesRes.rows,
      usageByModel: byModelRes.rows,
      plans: Object.values(PLANS),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/plan', requirePermission('billing:manage'), async (req, res, next) => {
  try {
    const body = changePlanSchema.parse(req.body);
    const invoice = await switchTenantPlan({
      tenantId: req.auth!.tenantId,
      planCode: body.plan_code,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      requestId: req.requestId,
    });
    res.json({ ok: true, invoice });
  } catch (err) {
    next(err);
  }
});

export default router;
