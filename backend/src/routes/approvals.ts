import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { resolveApprovalAndResume } from '../services/orchestrator';

const router = Router();
router.use(requireAuth);

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  decision_note: z.string().max(400).optional(),
});

router.get('/', requirePermission('approvals:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const status = req.query.status as string | undefined;
    const params: any[] = [req.auth!.tenantId];
    let filter = '';
    if (status) {
      params.push(status);
      filter = ' AND ar.status = $2';
    }
    const { rows } = await db.query(
      `SELECT ar.*, a.name AS agent_name, t.name AS tool_name, t.slug AS tool_slug, e.input_text
       FROM approval_requests ar
       INNER JOIN agents a ON a.id = ar.agent_id
       LEFT JOIN tools t ON t.id = ar.tool_id
       INNER JOIN executions e ON e.id = ar.execution_id
       WHERE ar.tenant_id = $1${filter}
       ORDER BY CASE WHEN ar.status = 'pending' THEN 0 ELSE 1 END, ar.created_at DESC`,
      params
    );
    res.json({ approvals: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/decide', requirePermission('approvals:decide'), async (req, res, next) => {
  try {
    const body = decisionSchema.parse(req.body);
    const execution = await resolveApprovalAndResume({
      tenantId: req.auth!.tenantId,
      approvalId: String(req.params.id),
      decision: body.decision,
      decisionNote: body.decision_note,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      requestId: req.requestId,
    });
    res.json({ ok: true, execution });
  } catch (err) {
    next(err);
  }
});

export default router;
