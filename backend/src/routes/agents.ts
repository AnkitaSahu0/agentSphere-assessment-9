import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { newId } from '../services/crypto';
import { recordAudit } from '../services/audit';

const router = Router();
router.use(requireAuth);

const workflowStepSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  type: z.enum(['guardrail', 'retrieval', 'reasoning', 'tool_call', 'approval_gate', 'output']),
  config: z.record(z.any()).optional().default({}),
});

const createAgentSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(400).optional().default(''),
  provider_config_id: z.string().nullable().optional(),
  model_override: z.string().nullable().optional(),
  system_prompt: z.string().min(10).max(8000),
  workflow_steps: z.array(workflowStepSchema).optional().default([]),
  tool_ids: z.array(z.string()).optional().default([]),
  max_steps: z.number().int().min(1).max(25).optional().default(6),
  max_cost_usd: z.number().positive().max(25).optional().default(0.5),
  temperature: z.number().min(0).max(2).optional().default(0.2),
  retrieval_top_k: z.number().int().min(0).max(20).optional().default(4),
});

const updateAgentSchema = createAgentSchema.partial().extend({
  status: z.enum(['active', 'paused', 'archived']).optional(),
});

router.get('/', requirePermission('agents:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows: agents } = await db.query<any>(
      `SELECT a.*,
              p.name AS provider_name,
              p.provider_type,
              p.default_model AS provider_default_model
       FROM agents a
       LEFT JOIN provider_configs p ON p.id = a.provider_config_id
       WHERE a.tenant_id = $1
       ORDER BY a.created_at DESC`,
      [req.auth!.tenantId]
    );

    const { rows: activePrompts } = await db.query<any>(
      'SELECT * FROM prompt_versions WHERE tenant_id = $1 AND is_active = TRUE',
      [req.auth!.tenantId]
    );
    const { rows: toolLinks } = await db.query<any>(
      `SELECT at.agent_id, t.id, t.name, t.slug, t.requires_approval
       FROM agent_tools at
       INNER JOIN tools t ON t.id = at.tool_id
       WHERE at.tenant_id = $1`,
      [req.auth!.tenantId]
    );

    const promptMap = new Map(activePrompts.map((p) => [p.agent_id, p]));
    const toolsByAgent = new Map<string, any[]>();
    for (const tl of toolLinks) {
      const list = toolsByAgent.get(tl.agent_id) || [];
      list.push({ id: tl.id, name: tl.name, slug: tl.slug, requires_approval: tl.requires_approval });
      toolsByAgent.set(tl.agent_id, list);
    }

    res.json({
      agents: agents.map((a) => ({
        ...a,
        active_prompt: promptMap.get(a.id) || null,
        tools: toolsByAgent.get(a.id) || [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('agents:write'), async (req, res, next) => {
  try {
    const body = createAgentSchema.parse(req.body);
    const db = await getDb();
    const agentId = newId('agt');
    const promptId = newId('prm');
    const slug = `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;

    const defaultWorkflow = body.workflow_steps.length
      ? body.workflow_steps
      : [
          { id: 'step-1', title: 'Prompt Injection Guardrail', type: 'guardrail', config: {} },
          { id: 'step-2', title: 'Tenant Vector Retrieval', type: 'retrieval', config: { topK: body.retrieval_top_k } },
          { id: 'step-3', title: 'Model Reasoning & Tool Selection', type: 'reasoning', config: {} },
          { id: 'step-4', title: 'Output Redaction & Audit', type: 'output', config: {} },
        ];

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO agents
          (id, tenant_id, name, slug, description, provider_config_id, model_override, workflow_steps, max_steps, max_cost_usd, temperature, retrieval_top_k, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active',$13)`,
        [
          agentId,
          req.auth!.tenantId,
          body.name,
          slug,
          body.description,
          body.provider_config_id || null,
          body.model_override || null,
          JSON.stringify(defaultWorkflow),
          body.max_steps,
          body.max_cost_usd,
          body.temperature,
          body.retrieval_top_k,
          req.auth!.userId,
        ]
      );

      await tx.query(
        `INSERT INTO prompt_versions
          (id, tenant_id, agent_id, version_number, semver, system_prompt, changelog, status, is_active, created_by, reviewed_by, reviewed_at)
         VALUES ($1,$2,$3,1,'1.0.0',$4,'Initial production release','approved',TRUE,$5,$5,NOW())`,
        [promptId, req.auth!.tenantId, agentId, body.system_prompt, req.auth!.userId]
      );

      for (const toolId of body.tool_ids) {
        const toolCheck = await tx.query('SELECT id FROM tools WHERE id = $1 AND tenant_id = $2', [toolId, req.auth!.tenantId]);
        if (toolCheck.rows.length) {
          await tx.query(
            'INSERT INTO agent_tools (agent_id, tool_id, tenant_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            [agentId, toolId, req.auth!.tenantId]
          );
        }
      }

      await recordAudit(
        {
          tenantId: req.auth!.tenantId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorRole: req.auth!.role,
          action: 'agent.created',
          resourceType: 'agent',
          resourceId: agentId,
          requestId: req.requestId,
          metadata: { name: body.name, tool_count: body.tool_ids.length },
        },
        tx
      );
    });

    const created = (await db.query('SELECT * FROM agents WHERE id = $1', [agentId])).rows[0];
    res.status(201).json({ agent: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requirePermission('agents:write'), async (req, res, next) => {
  try {
    const body = updateAgentSchema.parse(req.body);
    const db = await getDb();
    const existingRes = await db.query<any>('SELECT * FROM agents WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!existingRes.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Agent not found', requestId: req.requestId } });
    }
    const cur = existingRes.rows[0];

    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE agents
         SET name = $3,
             description = $4,
             provider_config_id = $5,
             model_override = $6,
             workflow_steps = $7,
             max_steps = $8,
             max_cost_usd = $9,
             temperature = $10,
             retrieval_top_k = $11,
             status = $12,
             updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2`,
        [
          req.params.id,
          req.auth!.tenantId,
          body.name ?? cur.name,
          body.description ?? cur.description,
          body.provider_config_id !== undefined ? body.provider_config_id : cur.provider_config_id,
          body.model_override !== undefined ? body.model_override : cur.model_override,
          JSON.stringify(body.workflow_steps ?? cur.workflow_steps),
          body.max_steps ?? cur.max_steps,
          body.max_cost_usd ?? cur.max_cost_usd,
          body.temperature ?? cur.temperature,
          body.retrieval_top_k ?? cur.retrieval_top_k,
          body.status ?? cur.status,
        ]
      );

      if (body.tool_ids) {
        await tx.query('DELETE FROM agent_tools WHERE agent_id = $1 AND tenant_id = $2', [req.params.id, req.auth!.tenantId]);
        for (const tid of body.tool_ids) {
          const check = await tx.query('SELECT id FROM tools WHERE id = $1 AND tenant_id = $2', [tid, req.auth!.tenantId]);
          if (check.rows.length) {
            await tx.query('INSERT INTO agent_tools (agent_id, tool_id, tenant_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
              req.params.id,
              tid,
              req.auth!.tenantId,
            ]);
          }
        }
      }
    });

    const updated = (await db.query('SELECT * FROM agents WHERE id = $1', [req.params.id])).rows[0];
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('agents:write'), async (req, res, next) => {
  try {
    const db = await getDb();
    const del = await db.query('DELETE FROM agents WHERE id = $1 AND tenant_id = $2 RETURNING id', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!del.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Agent not found', requestId: req.requestId } });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
