import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { rateLimit } from '../middleware/rateLimit';
import { metricsCounter } from '../middleware/requestId';
import { startExecution } from '../services/orchestrator';
import { recordAudit } from '../services/audit';

const router = Router();
router.use(requireAuth);

const runExecutionSchema = z.object({
  agent_id: z.string().min(1),
  input: z.string().min(1).max(8000),
  idempotency_key: z.string().max(128).optional(),
  simulate_outage: z.boolean().optional().default(false),
  simulate_malformed: z.boolean().optional().default(false),
  simulate_loop: z.boolean().optional().default(false),
});

router.get('/', requirePermission('executions:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const statusFilter = req.query.status as string | undefined;
    const limit = Math.min(Number(req.query.limit || 25), 100);
    const offset = Math.max(Number(req.query.offset || 0), 0);

    const params: any[] = [req.auth!.tenantId];
    let where = 'WHERE e.tenant_id = $1';
    if (statusFilter) {
      params.push(statusFilter);
      where += ` AND e.status = $${params.length}`;
    }
    params.push(limit, offset);

    const { rows } = await db.query(
      `SELECT e.*, a.name AS agent_name
       FROM executions e
       INNER JOIN agents a ON a.id = e.agent_id
       ${where}
       ORDER BY e.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({ executions: rows, limit, offset });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('executions:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const execRes = await db.query<any>(
      `SELECT e.*, a.name AS agent_name
       FROM executions e
       INNER JOIN agents a ON a.id = e.agent_id
       WHERE e.id = $1 AND e.tenant_id = $2`,
      [req.params.id, req.auth!.tenantId]
    );
    if (!execRes.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Execution not found', requestId: req.requestId } });
    }
    const stepsRes = await db.query(
      'SELECT * FROM execution_steps WHERE execution_id = $1 AND tenant_id = $2 ORDER BY step_index ASC',
      [req.params.id, req.auth!.tenantId]
    );
    res.json({ execution: execRes.rows[0], steps: stepsRes.rows });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermission('executions:run'),
  rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: 'exec' }),
  async (req, res, next) => {
    try {
      const body = runExecutionSchema.parse(req.body);
      metricsCounter.executionsStarted += 1;

      const result = await startExecution({
        tenantId: req.auth!.tenantId,
        agentId: body.agent_id,
        inputText: body.input,
        triggeredBy: req.auth!.userId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        idempotencyKey: body.idempotency_key || req.header('idempotency-key') || null,
        correlationId: req.requestId,
        simulateOutage: body.simulate_outage,
        simulateMalformed: body.simulate_malformed,
        simulateLoop: body.simulate_loop,
      });

      const status = result.execution.status === 'budget_exceeded' ? 402 : 201;
      res.status(status).json(result);
    } catch (err) {
      next(err);
    }
  }
);

// Server-Sent Events live trace stream
router.post('/stream', requirePermission('executions:run'), async (req, res, next) => {
  try {
    const body = runExecutionSchema.parse(req.body);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    res.write(`data: ${JSON.stringify({ type: 'started', requestId: req.requestId })}\n\n`);
    const result = await startExecution({
      tenantId: req.auth!.tenantId,
      agentId: body.agent_id,
      inputText: body.input,
      triggeredBy: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      idempotencyKey: body.idempotency_key || null,
      correlationId: req.requestId,
    });

    for (const step of result.steps) {
      res.write(`data: ${JSON.stringify({ type: 'step', step })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ type: 'complete', execution: result.execution })}\n\n`);
    res.end();
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requirePermission('executions:run'), async (req, res, next) => {
  try {
    const db = await getDb();
    const curRes = await db.query<any>('SELECT * FROM executions WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!curRes.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Execution not found', requestId: req.requestId } });
    }
    const exec = curRes.rows[0];
    if (['completed', 'failed', 'cancelled'].includes(exec.status)) {
      return res.status(409).json({ error: { code: 'ALREADY_TERMINAL', message: `Execution already '${exec.status}'`, requestId: req.requestId } });
    }
    await db.query(
      `UPDATE executions SET status = 'cancelled', error_message = 'Cancelled by operator', completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [exec.id]
    );
    await db.query(
      `UPDATE approval_requests SET status = 'expired' WHERE execution_id = $1 AND status = 'pending'`,
      [exec.id]
    );
    await recordAudit({
      tenantId: req.auth!.tenantId,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'execution.cancelled',
      resourceType: 'execution',
      resourceId: exec.id,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
