import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { getDb } from '../db/client';
import { sha256Hex } from '../services/crypto';

export type TenantRole = 'org_owner' | 'ai_builder' | 'workflow_operator' | 'auditor' | 'platform_admin';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  tenantId: string;
  tenantName: string;
  role: TenantRole;
  authType: 'jwt' | 'api_key';
  scopes?: string[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  tenantId: string;
  role: TenantRole;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_TTL as any });
}

export function signRefreshToken(payload: { sub: string; tenantId: string; jti: string }): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, { expiresIn: env.JWT_REFRESH_TTL as any });
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const apiKeyHeader = req.header('x-api-key');
    const authHeader = req.header('authorization');
    const db = await getDb();

    if (apiKeyHeader) {
      const hash = sha256Hex(apiKeyHeader.trim());
      const keyRes = await db.query<any>(
        `SELECT ak.*, t.name AS tenant_name, t.status AS tenant_status
         FROM api_keys ak
         INNER JOIN tenants t ON t.id = ak.tenant_id
         WHERE ak.key_hash = $1 AND ak.revoked_at IS NULL`,
        [hash]
      );
      if (!keyRes.rows.length) {
        return res.status(401).json({ error: { code: 'INVALID_API_KEY', message: 'Invalid or revoked API key', requestId: req.requestId } });
      }
      const keyRow = keyRes.rows[0];
      if (keyRow.expires_at && new Date(keyRow.expires_at) < new Date()) {
        return res.status(401).json({ error: { code: 'EXPIRED_API_KEY', message: 'API key has expired', requestId: req.requestId } });
      }
      if (keyRow.tenant_status !== 'active') {
        return res.status(403).json({ error: { code: 'TENANT_SUSPENDED', message: 'Tenant workspace is suspended', requestId: req.requestId } });
      }
      await db.query('UPDATE api_keys SET last_used_at = NOW() WHERE id = $1', [keyRow.id]);

      req.auth = {
        userId: keyRow.created_by,
        email: `apikey:${keyRow.key_prefix}`,
        fullName: keyRow.name,
        tenantId: keyRow.tenant_id,
        tenantName: keyRow.tenant_name,
        role: 'workflow_operator',
        authType: 'api_key',
        scopes: Array.isArray(keyRow.scopes) ? keyRow.scopes : [],
      };
      return next();
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication token required', requestId: req.requestId } });
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;

    const requestedTenantId = req.header('x-tenant-id') || decoded.tenantId;
    const memRes = await db.query<any>(
      `SELECT tm.role, u.is_active, u.email, u.full_name, t.name AS tenant_name, t.status AS tenant_status
       FROM tenant_memberships tm
       INNER JOIN users u ON u.id = tm.user_id
       INNER JOIN tenants t ON t.id = tm.tenant_id
       WHERE tm.user_id = $1 AND tm.tenant_id = $2`,
      [decoded.sub, requestedTenantId]
    );

    if (!memRes.rows.length) {
      return res.status(403).json({ error: { code: 'TENANT_ACCESS_DENIED', message: 'You do not belong to the requested tenant', requestId: req.requestId } });
    }

    const row = memRes.rows[0];
    if (!row.is_active) {
      return res.status(403).json({ error: { code: 'ACCOUNT_DISABLED', message: 'User account is disabled', requestId: req.requestId } });
    }

    req.auth = {
      userId: decoded.sub,
      email: row.email,
      fullName: row.full_name,
      tenantId: requestedTenantId,
      tenantName: row.tenant_name,
      role: row.role as TenantRole,
      authType: 'jwt',
    };
    next();
  } catch (err: any) {
    return res.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: err?.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token',
        requestId: req.requestId,
      },
    });
  }
}
