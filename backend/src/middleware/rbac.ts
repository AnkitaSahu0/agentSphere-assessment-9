import { NextFunction, Request, Response } from 'express';
import { TenantRole } from './auth';

export type Permission =
  | 'tenant:read'
  | 'tenant:manage'
  | 'apikeys:manage'
  | 'providers:read'
  | 'providers:manage'
  | 'agents:read'
  | 'agents:write'
  | 'prompts:read'
  | 'prompts:write'
  | 'prompts:approve'
  | 'tools:read'
  | 'tools:write'
  | 'knowledge:read'
  | 'knowledge:write'
  | 'executions:read'
  | 'executions:run'
  | 'approvals:read'
  | 'approvals:decide'
  | 'billing:read'
  | 'billing:manage'
  | 'audit:read'
  | 'incident:simulate';

const ROLE_PERMISSIONS: Record<TenantRole, Permission[]> = {
  platform_admin: [
    'tenant:read', 'tenant:manage', 'apikeys:manage', 'providers:read', 'providers:manage',
    'agents:read', 'agents:write', 'prompts:read', 'prompts:write', 'prompts:approve',
    'tools:read', 'tools:write', 'knowledge:read', 'knowledge:write',
    'executions:read', 'executions:run', 'approvals:read', 'approvals:decide',
    'billing:read', 'billing:manage', 'audit:read', 'incident:simulate',
  ],
  org_owner: [
    'tenant:read', 'tenant:manage', 'apikeys:manage', 'providers:read', 'providers:manage',
    'agents:read', 'agents:write', 'prompts:read', 'prompts:write', 'prompts:approve',
    'tools:read', 'tools:write', 'knowledge:read', 'knowledge:write',
    'executions:read', 'executions:run', 'approvals:read', 'approvals:decide',
    'billing:read', 'billing:manage', 'audit:read', 'incident:simulate',
  ],
  ai_builder: [
    'tenant:read', 'providers:read', 'agents:read', 'agents:write',
    'prompts:read', 'prompts:write', 'tools:read', 'tools:write',
    'knowledge:read', 'knowledge:write', 'executions:read', 'executions:run',
    'approvals:read', 'billing:read',
  ],
  workflow_operator: [
    'tenant:read', 'providers:read', 'agents:read', 'prompts:read', 'tools:read',
    'knowledge:read', 'executions:read', 'executions:run',
    'approvals:read', 'approvals:decide', 'billing:read',
  ],
  auditor: [
    'tenant:read', 'providers:read', 'agents:read', 'prompts:read', 'tools:read',
    'knowledge:read', 'executions:read', 'approvals:read', 'billing:read', 'audit:read',
  ],
};

export function hasPermission(role: TenantRole, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

export function requirePermission(perm: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required', requestId: req.requestId } });
    }
    if (auth.authType === 'api_key') {
      const scopes = auth.scopes || [];
      if (!scopes.includes(perm) && !scopes.includes('*')) {
        return res.status(403).json({
          error: { code: 'INSUFFICIENT_SCOPE', message: `API key missing scope '${perm}'`, requestId: req.requestId },
        });
      }
      return next();
    }
    if (!hasPermission(auth.role, perm)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Role '${auth.role}' is not authorized for '${perm}'`,
          requestId: req.requestId,
        },
      });
    }
    next();
  };
}
