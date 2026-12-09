import { DbClient, getDb } from '../db/client';
import { newId } from './crypto';

export interface AuditInput {
  tenantId: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, any>;
}

export async function recordAudit(input: AuditInput, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride || (await getDb());
  await db.query(
    `INSERT INTO audit_logs
      (id, tenant_id, actor_user_id, actor_email, actor_role, action, resource_type, resource_id, request_id, ip_address, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      newId('aud'),
      input.tenantId,
      input.actorUserId || null,
      input.actorEmail || null,
      input.actorRole || null,
      input.action,
      input.resourceType,
      input.resourceId || null,
      input.requestId || null,
      input.ipAddress || null,
      JSON.stringify(input.metadata || {}),
    ]
  );
}
