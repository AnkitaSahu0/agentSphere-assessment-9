import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env';
import { getDb } from '../db/client';
import { requireAuth, signAccessToken, signRefreshToken, TenantRole } from '../middleware/auth';
import { hashPassword, newId, sha256Hex, verifyPassword } from '../services/crypto';
import { recordAudit } from '../services/audit';
import { PLANS } from '../services/billing';

const router = Router();

const registerSchema = z.object({
  organizationName: z.string().min(2).max(80),
  fullName: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  plan: z.enum(['starter', 'growth', 'enterprise']).optional().default('starter'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  tenantSlug: z.string().optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'org'
  );
}

router.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const db = await getDb();
    const email = body.email.toLowerCase().trim();

    const existingUser = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length) {
      return res.status(409).json({
        error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists', requestId: req.requestId },
      });
    }

    const plan = PLANS[body.plan];
    const tenantId = newId('ten');
    const userId = newId('usr');
    const baseSlug = slugify(body.organizationName);
    const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
    const passwordHash = await hashPassword(body.password);

    const refreshId = newId('rt');
    const refreshToken = signRefreshToken({ sub: userId, tenantId, jti: refreshId });
    const refreshHash = sha256Hex(refreshToken);

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO tenants (id, name, slug, plan, monthly_token_limit, monthly_spend_limit_usd, max_concurrent_executions)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [tenantId, body.organizationName.trim(), slug, plan.code, plan.monthlyTokenLimit, plan.monthlySpendLimitUsd, plan.maxConcurrentExecutions]
      );
      await tx.query(
        `INSERT INTO users (id, email, full_name, password_hash) VALUES ($1,$2,$3,$4)`,
        [userId, email, body.fullName.trim(), passwordHash]
      );
      await tx.query(
        `INSERT INTO tenant_memberships (id, tenant_id, user_id, role) VALUES ($1,$2,$3,'org_owner')`,
        [newId('mem'), tenantId, userId]
      );
      await tx.query(
        `INSERT INTO provider_configs (id, tenant_id, name, provider_type, default_model, is_default, status)
         VALUES ($1,$2,'AgentSphere Managed Local Gateway','local-mock','agentsphere-local-v1',TRUE,'active')`,
        [newId('prv'), tenantId]
      );
      const now = new Date();
      const end = new Date(now.getTime() + 30 * 86400 * 1000);
      await tx.query(
        `INSERT INTO subscriptions (id, tenant_id, plan_code, plan_name, monthly_base_usd, included_tokens, overage_per_1k_usd, status, current_period_start, current_period_end)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'active',$8,$9)`,
        [newId('sub'), tenantId, plan.code, plan.name, plan.monthlyBaseUsd, plan.includedTokens, plan.overagePer1kUsd, now.toISOString(), end.toISOString()]
      );
      await tx.query(
        `INSERT INTO refresh_tokens (id, user_id, tenant_id, token_hash, expires_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [refreshId, userId, tenantId, refreshHash, new Date(Date.now() + 7 * 86400 * 1000).toISOString()]
      );
      await recordAudit(
        {
          tenantId,
          actorUserId: userId,
          actorEmail: email,
          actorRole: 'org_owner',
          action: 'tenant.registered',
          resourceType: 'tenant',
          resourceId: tenantId,
          requestId: req.requestId,
          ipAddress: req.ip,
        },
        tx
      );
    });

    const accessToken = signAccessToken({
      sub: userId,
      email,
      fullName: body.fullName.trim(),
      tenantId,
      role: 'org_owner',
    });

    res.status(201).json({
      accessToken,
      refreshToken,
      user: { id: userId, email, fullName: body.fullName.trim(), role: 'org_owner' },
      tenant: { id: tenantId, name: body.organizationName.trim(), slug, plan: plan.code },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const db = await getDb();
    const email = body.email.toLowerCase().trim();

    const userRes = await db.query<any>('SELECT * FROM users WHERE email = $1', [email]);
    if (!userRes.rows.length) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password', requestId: req.requestId } });
    }
    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: { code: 'ACCOUNT_DISABLED', message: 'Account is disabled', requestId: req.requestId } });
    }
    const ok = await verifyPassword(body.password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password', requestId: req.requestId } });
    }

    const memRes = await db.query<any>(
      `SELECT tm.role, t.id AS tenant_id, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
       FROM tenant_memberships tm
       INNER JOIN tenants t ON t.id = tm.tenant_id
       WHERE tm.user_id = $1
       ORDER BY tm.created_at ASC`,
      [user.id]
    );
    if (!memRes.rows.length) {
      return res.status(403).json({ error: { code: 'NO_TENANT', message: 'User has no active organization membership', requestId: req.requestId } });
    }

    const activeMembership = body.tenantSlug
      ? memRes.rows.find((m) => m.tenant_slug === body.tenantSlug) || memRes.rows[0]
      : memRes.rows[0];

    const refreshId = newId('rt');
    const refreshToken = signRefreshToken({
      sub: user.id,
      tenantId: activeMembership.tenant_id,
      jti: refreshId,
    });

    await db.query(
      `INSERT INTO refresh_tokens (id, user_id, tenant_id, token_hash, expires_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [refreshId, user.id, activeMembership.tenant_id, sha256Hex(refreshToken), new Date(Date.now() + 7 * 86400 * 1000).toISOString()]
    );

    await recordAudit({
      tenantId: activeMembership.tenant_id,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: activeMembership.role,
      action: 'auth.login',
      resourceType: 'session',
      resourceId: refreshId,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      fullName: user.full_name,
      tenantId: activeMembership.tenant_id,
      role: activeMembership.role as TenantRole,
    });

    res.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: activeMembership.role,
      },
      tenant: {
        id: activeMembership.tenant_id,
        name: activeMembership.tenant_name,
        slug: activeMembership.tenant_slug,
        plan: activeMembership.plan,
      },
      memberships: memRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const body = refreshSchema.parse(req.body);
    const decoded = jwt.verify(body.refreshToken, env.JWT_REFRESH_SECRET) as { sub: string; tenantId: string; jti: string };
    const db = await getDb();
    const tokenHash = sha256Hex(body.refreshToken);

    const rtRes = await db.query<any>(
      `SELECT rt.*, u.email, u.full_name, u.is_active, tm.role, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
       FROM refresh_tokens rt
       INNER JOIN users u ON u.id = rt.user_id
       INNER JOIN tenants t ON t.id = rt.tenant_id
       INNER JOIN tenant_memberships tm ON tm.user_id = rt.user_id AND tm.tenant_id = rt.tenant_id
       WHERE rt.token_hash = $1 AND rt.revoked_at IS NULL`,
      [tokenHash]
    );
    if (!rtRes.rows.length || new Date(rtRes.rows[0].expires_at) < new Date() || !rtRes.rows[0].is_active) {
      return res.status(401).json({ error: { code: 'REFRESH_REVOKED', message: 'Refresh token is invalid or revoked', requestId: req.requestId } });
    }
    const row = rtRes.rows[0];

    // Rotate refresh token cleanly
    const nextRefreshId = newId('rt');
    const nextRefreshToken = signRefreshToken({ sub: row.user_id, tenantId: row.tenant_id, jti: nextRefreshId });

    await db.transaction(async (tx) => {
      await tx.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
      await tx.query(
        'INSERT INTO refresh_tokens (id, user_id, tenant_id, token_hash, expires_at) VALUES ($1,$2,$3,$4,$5)',
        [nextRefreshId, row.user_id, row.tenant_id, sha256Hex(nextRefreshToken), new Date(Date.now() + 7 * 86400 * 1000).toISOString()]
      );
    });

    const accessToken = signAccessToken({
      sub: row.user_id,
      email: row.email,
      fullName: row.full_name,
      tenantId: row.tenant_id,
      role: row.role as TenantRole,
    });

    res.json({
      accessToken,
      refreshToken: nextRefreshToken,
      user: { id: row.user_id, email: row.email, fullName: row.full_name, role: row.role },
      tenant: { id: row.tenant_id, name: row.tenant_name, slug: row.tenant_slug, plan: row.plan },
    });
  } catch {
    res.status(401).json({ error: { code: 'INVALID_REFRESH', message: 'Refresh token invalid', requestId: req.requestId } });
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const { refreshToken } = req.body || {};
    if (typeof refreshToken === 'string' && refreshToken.length > 0) {
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1', [sha256Hex(refreshToken)]);
    } else {
      await db.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND tenant_id = $2', [
        req.auth!.userId,
        req.auth!.tenantId,
      ]);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const tenantRes = await db.query<any>('SELECT * FROM tenants WHERE id = $1', [req.auth!.tenantId]);
    const memRes = await db.query<any>(
      `SELECT tm.role, t.id AS tenant_id, t.name AS tenant_name, t.slug AS tenant_slug, t.plan
       FROM tenant_memberships tm
       INNER JOIN tenants t ON t.id = tm.tenant_id
       WHERE tm.user_id = $1`,
      [req.auth!.userId]
    );
    res.json({
      user: {
        id: req.auth!.userId,
        email: req.auth!.email,
        fullName: req.auth!.fullName,
        role: req.auth!.role,
      },
      tenant: tenantRes.rows[0],
      memberships: memRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
