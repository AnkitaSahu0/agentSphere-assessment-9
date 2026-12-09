import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { encryptSecret, newId } from '../services/crypto';
import { recordAudit } from '../services/audit';
import { validateToolEndpointUrl } from '../services/security';

const router = Router();
router.use(requireAuth);

const createToolSchema = z.object({
  name: z.string().min(2).max(80),
  slug: z.string().min(2).max(64).regex(/^[a-z0-9-_]+$/),
  description: z.string().min(5).max(500),
  tool_type: z.enum(['builtin', 'http_webhook', 'knowledge_search']),
  endpoint_url: z.string().optional().nullable(),
  http_method: z.enum(['GET', 'POST', 'PUT', 'PATCH']).optional().default('POST'),
  input_schema: z.record(z.any()).optional().default({ type: 'object', properties: {} }),
  requires_approval: z.boolean().optional().default(false),
  headers: z.record(z.string()).optional(),
  version: z.string().optional().default('1.0.0'),
});

router.get('/', requirePermission('tools:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows } = await db.query<any>(
      `SELECT id, tenant_id, name, slug, description, tool_type, endpoint_url, http_method, input_schema, requires_approval, is_enabled, version, created_at
       FROM tools WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [req.auth!.tenantId]
    );
    res.json({ tools: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('tools:write'), async (req, res, next) => {
  try {
    const body = createToolSchema.parse(req.body);
    if (body.tool_type === 'http_webhook') {
      if (!body.endpoint_url) {
        return res.status(400).json({ error: { code: 'ENDPOINT_REQUIRED', message: 'endpoint_url is required for HTTP webhook tools', requestId: req.requestId } });
      }
      const urlCheck = validateToolEndpointUrl(body.endpoint_url);
      if (!urlCheck.valid) {
        return res.status(400).json({ error: { code: 'SSRF_BLOCKED', message: urlCheck.reason, requestId: req.requestId } });
      }
    }

    const db = await getDb();
    const id = newId('tol');
    let encHeaders: { ciphertext: string; iv: string; tag: string } | null = null;
    if (body.headers && Object.keys(body.headers).length > 0) {
      encHeaders = encryptSecret(JSON.stringify(body.headers));
    }

    await db.query(
      `INSERT INTO tools
        (id, tenant_id, name, slug, description, tool_type, endpoint_url, http_method, input_schema, requires_approval, encrypted_headers, headers_iv, headers_tag, is_enabled, version, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,$14,$15)`,
      [
        id,
        req.auth!.tenantId,
        body.name,
        body.slug,
        body.description,
        body.tool_type,
        body.endpoint_url || null,
        body.http_method,
        JSON.stringify(body.input_schema),
        body.requires_approval,
        encHeaders?.ciphertext || null,
        encHeaders?.iv || null,
        encHeaders?.tag || null,
        body.version,
        req.auth!.userId,
      ]
    );

    await recordAudit({
      tenantId: req.auth!.tenantId,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'tool.registered',
      resourceType: 'tool',
      resourceId: id,
      requestId: req.requestId,
      metadata: { slug: body.slug, requires_approval: body.requires_approval },
    });

    const created = (
      await db.query(
        'SELECT id, tenant_id, name, slug, description, tool_type, endpoint_url, http_method, input_schema, requires_approval, is_enabled, version, created_at FROM tools WHERE id = $1',
        [id]
      )
    ).rows[0];
    res.status(201).json({ tool: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requirePermission('tools:write'), async (req, res, next) => {
  try {
    const db = await getDb();
    const curRes = await db.query<any>('SELECT * FROM tools WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!curRes.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Tool not found', requestId: req.requestId } });
    }
    const cur = curRes.rows[0];
    const requiresApproval = typeof req.body.requires_approval === 'boolean' ? req.body.requires_approval : cur.requires_approval;
    const isEnabled = typeof req.body.is_enabled === 'boolean' ? req.body.is_enabled : cur.is_enabled;

    await db.query('UPDATE tools SET requires_approval = $3, is_enabled = $4, updated_at = NOW() WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.auth!.tenantId,
      requiresApproval,
      isEnabled,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('tools:write'), async (req, res, next) => {
  try {
    const db = await getDb();
    const del = await db.query('DELETE FROM tools WHERE id = $1 AND tenant_id = $2 RETURNING id', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!del.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Tool not found', requestId: req.requestId } });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
