import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { generateScopedApiKey, hashPassword, newId } from '../services/crypto';
import { recordAudit } from '../services/audit';

const router = Router();
router.use(requireAuth);

const updateLimitsSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  monthly_token_limit: z.number().int().positive().max(100_000_000).optional(),
  monthly_spend_limit_usd: z.number().positive().max(100_000).optional(),
  max_steps_per_execution: z.number().int().min(1).max(30).optional(),
  max_concurrent_executions: z.number().int().min(1).max(100).optional(),
});

const inviteMemberSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
  role: z.enum(['org_owner', 'ai_builder', 'workflow_operator', 'auditor', 'platform_admin']),
});

const updateRoleSchema = z.object({
  role: z.enum(['org_owner', 'ai_builder', 'workflow_operator', 'auditor', 'platform_admin']),
});

const createApiKeySchema = z.object({
  name: z.string().min(2).max(64),
  scopes: z.array(z.string()).min(1),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

router.get('/current', requirePermission('tenant:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const tenantRes = await db.query('SELECT * FROM tenants WHERE id = $1', [req.auth!.tenantId]);
    res.json({ tenant: tenantRes.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/current', requirePermission('tenant:manage'), async (req, res, next) => {
  try {
    const body = updateLimitsSchema.parse(req.body);
    const db = await getDb();
    const current = (await db.query<any>('SELECT * FROM tenants WHERE id = $1', [req.auth!.tenantId])).rows[0];
    const updated = await db.query<any>(
      `UPDATE tenants
       SET name = $2,
           monthly_token_limit = $3,
           monthly_spend_limit_usd = $4,
           max_steps_per_execution = $5,
           max_concurrent_executions = $6,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        req.auth!.tenantId,
        body.name ?? current.name,
        body.monthly_token_limit ?? current.monthly_token_limit,
        body.monthly_spend_limit_usd ?? current.monthly_spend_limit_usd,
        body.max_steps_per_execution ?? current.max_steps_per_execution,
        body.max_concurrent_executions ?? current.max_concurrent_executions,
      ]
    );
    await recordAudit({
      tenantId: req.auth!.tenantId,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'tenant.settings_updated',
      resourceType: 'tenant',
      resourceId: req.auth!.tenantId,
      requestId: req.requestId,
      metadata: body,
    });
    res.json({ tenant: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/members', requirePermission('tenant:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT tm.id, tm.role, tm.created_at, u.id AS user_id, u.email, u.full_name, u.is_active
       FROM tenant_memberships tm
       INNER JOIN users u ON u.id = tm.user_id
       WHERE tm.tenant_id = $1
       ORDER BY tm.created_at ASC`,
      [req.auth!.tenantId]
    );
    res.json({ members: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/members', requirePermission('tenant:manage'), async (req, res, next) => {
  try {
    const body = inviteMemberSchema.parse(req.body);
    const db = await getDb();
    const email = body.email.toLowerCase().trim();

    let userRes = await db.query<any>('SELECT * FROM users WHERE email = $1', [email]);
    let userId: string;
    if (userRes.rows.length) {
      userId = userRes.rows[0].id;
    } else {
      userId = newId('usr');
      await db.query('INSERT INTO users (id, email, full_name, password_hash) VALUES ($1,$2,$3,$4)', [
        userId,
        email,
        body.fullName.trim(),
        await hashPassword(body.password),
      ]);
    }

    const memId = newId('mem');
    await db.query(
      `INSERT INTO tenant_memberships (id, tenant_id, user_id, role)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [memId, req.auth!.tenantId, userId, body.role]
    );

    await recordAudit({
      tenantId: req.auth!.tenantId,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'tenant.member_added',
      resourceType: 'membership',
      resourceId: userId,
      requestId: req.requestId,
      metadata: { email, role: body.role },
    });

    res.status(201).json({ ok: true, userId, email, role: body.role });
  } catch (err) {
    next(err);
  }
});

router.patch('/members/:userId', requirePermission('tenant:manage'), async (req, res, next) => {
  try {
    const body = updateRoleSchema.parse(req.body);
    const db = await getDb();
    const result = await db.query(
      'UPDATE tenant_memberships SET role = $3 WHERE tenant_id = $1 AND user_id = $2 RETURNING *',
      [req.auth!.tenantId, req.params.userId, body.role]
    );
    if (!result.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Member not found', requestId: req.requestId } });
    }
    await recordAudit({
      tenantId: req.auth!.tenantId,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'tenant.member_role_updated',
      resourceType: 'membership',
      resourceId: String(req.params.userId),
      requestId: req.requestId,
      metadata: { role: body.role },
    });
    res.json({ membership: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/api-keys', requirePermission('apikeys:manage'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT id, name, key_prefix, scopes, last_used_at, revoked_at, expires_at, created_at
       FROM api_keys WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [req.auth!.tenantId]
    );
    res.json({ apiKeys: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/api-keys', requirePermission('apikeys:manage'), async (req, res, next) => {
  try {
    const body = createApiKeySchema.parse(req.body);
    const db = await getDb();
    const { rawKey, prefix, hash } = generateScopedApiKey();
    const id = newId('key');
    const expiresAt = body.expiresInDays ? new Date(Date.now() + body.expiresInDays * 86400 * 1000).toISOString() : null;

    await db.query(
      `INSERT INTO api_keys (id, tenant_id, created_by, name, key_prefix, key_hash, scopes, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, req.auth!.tenantId, req.auth!.userId, body.name, prefix, hash, JSON.stringify(body.scopes), expiresAt]
    );

    await recordAudit({
      tenantId: req.auth!.tenantId,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'apikey.created',
      resourceType: 'api_key',
      resourceId: id,
      requestId: req.requestId,
      metadata: { name: body.name, scopes: body.scopes },
    });

    res.status(201).json({
      apiKey: { id, name: body.name, key_prefix: prefix, scopes: body.scopes, expires_at: expiresAt },
      rawKey, // Shown once on creation
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/api-keys/:id', requirePermission('apikeys:manage'), async (req, res, next) => {
  try {
    const db = await getDb();
    const result = await db.query(
      'UPDATE api_keys SET revoked_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [req.params.id, req.auth!.tenantId]
    );
    if (!result.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API key not found', requestId: req.requestId } });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
